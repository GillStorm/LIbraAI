import requests
import xml.etree.ElementTree as ET
from database import SessionLocal, engine
import models
import time
from sentence_transformers import SentenceTransformer
from routers.auth import get_password_hash

# Initialize DB tables
models.Base.metadata.create_all(bind=engine)

def seed_users():
    """Seed initial demo users: admin/librarian, student, faculty."""
    db = SessionLocal()
    users_data = [
        {"name": "Admin Librarian", "email": "admin@libra.ai", "password": "admin123", "role": "librarian"},
        {"name": "Alice Student", "email": "student@libra.ai", "password": "student123", "role": "student"},
        {"name": "Prof. Alan Turing", "email": "faculty@libra.ai", "password": "faculty123", "role": "faculty"},
    ]
    added = 0
    for u in users_data:
        existing = db.query(models.User).filter(models.User.email == u["email"]).first()
        if not existing:
            user = models.User(
                name=u["name"],
                email=u["email"],
                hashed_password=get_password_hash(u["password"]),
                role=u["role"]
            )
            db.add(user)
            added += 1
    db.commit()
    db.close()
    if added > 0:
        print(f"Added {added} demo users (admin@libra.ai / student@libra.ai / faculty@libra.ai).")
    else:
        print("Demo users already present in database.")

def seed_books():
    """Seed standard computer science and AI books with copies."""
    db = SessionLocal()
    books_catalog = [
        {
            "title": "Database System Concepts (7th Edition)",
            "category": "Database Systems",
            "authors": ["Abraham Silberschatz", "Henry F. Korth", "S. Sudarshan"],
            "year": 2019,
            "isbn": "978-0078022159",
            "copies": 4
        },
        {
            "title": "Designing Data-Intensive Applications",
            "category": "Computer Science",
            "authors": ["Martin Kleppmann"],
            "year": 2017,
            "isbn": "978-1449373320",
            "copies": 3
        },
        {
            "title": "Artificial Intelligence: A Modern Approach (4th Edition)",
            "category": "Artificial Intelligence",
            "authors": ["Stuart Russell", "Peter Norvig"],
            "year": 2020,
            "isbn": "978-0134610993",
            "copies": 3
        },
        {
            "title": "Deep Learning",
            "category": "Artificial Intelligence",
            "authors": ["Ian Goodfellow", "Yoshua Bengio", "Aaron Courville"],
            "year": 2016,
            "isbn": "978-0262035613",
            "copies": 3
        },
        {
            "title": "Introduction to Algorithms (4th Edition)",
            "category": "Algorithms",
            "authors": ["Thomas H. Cormen", "Charles E. Leiserson", "Ronald L. Rivest", "Clifford Stein"],
            "year": 2022,
            "isbn": "978-0262046305",
            "copies": 5
        },
    ]

    added_books = 0
    for b in books_catalog:
        existing = db.query(models.Book).filter(models.Book.title == b["title"]).first()
        if not existing:
            # Find or create category
            cat = db.query(models.Category).filter(models.Category.name == b["category"]).first()
            if not cat:
                cat = models.Category(name=b["category"])
                db.add(cat)
                db.flush()

            # Find or create authors
            author_objs = []
            for a_name in b["authors"]:
                author = db.query(models.Author).filter(models.Author.name == a_name).first()
                if not author:
                    author = models.Author(name=a_name)
                    db.add(author)
                    db.flush()
                author_objs.append(author)

            book = models.Book(
                title=b["title"],
                year=b["year"],
                isbn=b["isbn"],
                category_id=cat.id,
                authors=author_objs
            )
            db.add(book)
            db.flush()

            # Add copies
            for _ in range(b["copies"]):
                copy = models.BookCopy(book_id=book.id, available=True)
                db.add(copy)

            added_books += 1

    db.commit()
    db.close()
    if added_books > 0:
        print(f"Added {added_books} catalog books with physical copies.")
    else:
        print("Catalog books already present in database.")

def seed_arxiv_data(max_results=50):
    db = SessionLocal()
    current_count = db.query(models.ResearchPaper).count()
    if current_count >= max_results:
        print(f"Database already contains {current_count} research papers. Skipping arXiv fetch.")
        db.close()
        return

    print(f"Fetching {max_results} papers from arXiv...")
    url = f'https://export.arxiv.org/api/query?search_query=all:deep+learning&start=0&max_results={max_results}'
    headers = {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 LibraAI/1.0'
    }

    try:
        response = requests.get(url, headers=headers, timeout=30)
        print(f"Response status: {response.status_code}")
        
        if response.status_code != 200 or not response.content.strip():
            print(f"arXiv returned non-200 or empty response (status {response.status_code}). Falling back to synthetic data...")
            db.close()
            seed_synthetic_data()
            return

        content = response.text
        if not content.strip().startswith('<?xml') and not content.strip().startswith('<feed'):
            print("arXiv returned non-XML response. Retrying once after 5s...")
            time.sleep(5)
            response = requests.get(url, headers=headers, timeout=30)
            content = response.text
            if not content.strip().startswith('<?xml') and not content.strip().startswith('<feed'):
                print("Falling back to synthetic data...")
                db.close()
                seed_synthetic_data()
                return

        root = ET.fromstring(content)
    except (requests.RequestException, ET.ParseError) as e:
        print(f"Network or XML parsing error: {e}. Falling back to synthetic data...")
        db.close()
        seed_synthetic_data()
        return

    namespaces = {'atom': 'http://www.w3.org/2005/Atom'}
    print("Loading embedding model (all-MiniLM-L6-v2)...")
    model = SentenceTransformer('all-MiniLM-L6-v2')

    papers_added = 0
    for entry in root.findall('atom:entry', namespaces):
        title_el = entry.find('atom:title', namespaces)
        summary_el = entry.find('atom:summary', namespaces)
        published_el = entry.find('atom:published', namespaces)

        if title_el is None or summary_el is None or published_el is None:
            continue

        title = title_el.text.replace('\n', ' ').strip()
        summary = summary_el.text.replace('\n', ' ').strip()
        published = published_el.text
        year = int(published[:4])

        pdf_url = ""
        for link in entry.findall('atom:link', namespaces):
            if link.attrib.get('title') == 'pdf':
                pdf_url = link.attrib.get('href')

        existing = db.query(models.ResearchPaper).filter(models.ResearchPaper.title == title).first()
        if not existing:
            embedding = model.encode(summary).tolist()
            authors = [author.find('atom:name', namespaces).text for author in entry.findall('atom:author', namespaces) if author.find('atom:name', namespaces) is not None]
            paper = models.ResearchPaper(
                title=title,
                abstract=summary,
                year=year,
                metadata_json={"source": "arxiv", "authors": authors},
                document_url=pdf_url,
                embedding=embedding
            )
            db.add(paper)
            papers_added += 1

            if papers_added % 10 == 0:
                print(f"Added {papers_added} papers...")

    db.commit()
    final_count = db.query(models.ResearchPaper).count()
    db.close()
    print(f"Successfully seeded {papers_added} new papers from arXiv. Total papers in DB: {final_count}.")

def seed_synthetic_data():
    """Fallback: seed with hardcoded sample papers if arXiv is unavailable."""
    print("Seeding with synthetic research paper data...")
    sample_papers = [
        {"title": "Deep Learning for Plant Disease Detection Using Convolutional Neural Networks", "abstract": "This paper presents a deep learning approach for automated plant disease detection from leaf images. We employ convolutional neural networks (CNNs) trained on a large dataset of healthy and diseased plant leaves. Our model achieves 96.5% accuracy in classifying 38 different plant diseases across 14 crop species. Transfer learning with ResNet-50 significantly improves performance on smaller datasets.", "year": 2023},
        {"title": "Attention Mechanisms in Natural Language Processing: A Comprehensive Survey", "abstract": "We present a comprehensive survey of attention mechanisms used in natural language processing tasks. Starting from the original sequence-to-sequence attention, we cover self-attention, multi-head attention, and the transformer architecture. We analyze their applications in machine translation, text summarization, question answering, and sentiment analysis.", "year": 2023},
        {"title": "Federated Learning for Privacy-Preserving Medical Image Analysis", "abstract": "This work proposes a federated learning framework for training deep neural networks on distributed medical imaging data without sharing patient information. Our approach enables multiple hospitals to collaboratively train diagnostic models while maintaining data privacy and complying with healthcare regulations such as HIPAA.", "year": 2024},
        {"title": "Graph Neural Networks for Molecular Property Prediction", "abstract": "We introduce a novel graph neural network architecture for predicting molecular properties directly from molecular graphs. Our model captures both local atomic environments and global molecular topology through message passing layers. Experiments on benchmark datasets show state-of-the-art performance in predicting solubility, toxicity, and binding affinity.", "year": 2023},
        {"title": "Reinforcement Learning for Autonomous Vehicle Navigation in Urban Environments", "abstract": "This paper addresses the challenge of autonomous vehicle navigation in complex urban environments using deep reinforcement learning. We propose a hierarchical decision-making framework that combines high-level route planning with low-level control policies. Our agent learns to handle intersections, pedestrian crossings, and dynamic obstacles.", "year": 2024},
        {"title": "Vision Transformers for Medical Image Segmentation", "abstract": "We adapt vision transformers (ViT) for medical image segmentation tasks including organ segmentation in CT scans and lesion detection in MRI. Our architecture combines the global context modeling of transformers with skip connections for preserving fine spatial details. Results demonstrate improvements over CNN-based methods on multiple medical imaging benchmarks.", "year": 2024},
        {"title": "Transfer Learning Approaches for Low-Resource Language Processing", "abstract": "This study explores transfer learning strategies for natural language processing in low-resource languages. We investigate multilingual pre-trained models, cross-lingual transfer, and data augmentation techniques. Our experiments cover named entity recognition, part-of-speech tagging, and sentiment analysis across 15 low-resource languages.", "year": 2023},
        {"title": "Generative Adversarial Networks for Synthetic Data Generation in Healthcare", "abstract": "We propose using generative adversarial networks (GANs) to generate synthetic medical records and imaging data for training machine learning models. Our approach addresses the scarcity of labeled medical data while preserving statistical properties and clinical relevance. Privacy analysis confirms that synthetic data does not leak patient information.", "year": 2023},
        {"title": "Explainable AI for Credit Risk Assessment in Financial Services", "abstract": "This paper presents an explainable artificial intelligence framework for credit risk assessment. We combine gradient boosting models with SHAP-based explanations to provide transparent lending decisions. Our system generates human-readable explanations for each prediction, enabling regulatory compliance and customer trust.", "year": 2024},
        {"title": "Neural Architecture Search for Edge Computing Applications", "abstract": "We introduce an efficient neural architecture search method optimized for edge computing devices with limited computational resources. Our approach uses a differentiable search strategy with hardware-aware constraints to discover architectures that balance accuracy and inference speed on mobile processors and IoT devices.", "year": 2023},
        {"title": "Self-Supervised Learning for Speech Recognition in Noisy Environments", "abstract": "This work proposes a self-supervised pre-training approach for robust speech recognition in noisy conditions. By learning representations from large amounts of unlabeled audio data, our model significantly outperforms supervised baselines when fine-tuned on small labeled datasets. We evaluate on real-world noisy speech benchmarks.", "year": 2024},
        {"title": "Multi-Modal Learning for Video Understanding and Captioning", "abstract": "We present a multi-modal deep learning framework that jointly processes visual, audio, and textual information for video understanding. Our model generates accurate video captions by attending to relevant visual frames, audio cues, and contextual text. Experiments on ActivityNet and MSR-VTT show competitive results.", "year": 2023},
        {"title": "Bayesian Deep Learning for Uncertainty Estimation in Medical Diagnosis", "abstract": "This paper applies Bayesian deep learning methods to quantify prediction uncertainty in medical diagnostic systems. We implement Monte Carlo dropout and deep ensembles for chest X-ray classification, demonstrating that uncertainty estimates correlate with diagnostic difficulty and can flag cases requiring expert review.", "year": 2024},
        {"title": "Knowledge Distillation for Efficient Object Detection Models", "abstract": "We propose a knowledge distillation framework for compressing large object detection models into lightweight architectures suitable for real-time applications. Our method transfers both classification knowledge and localization knowledge from teacher to student networks, achieving 3x speedup with less than 2% accuracy drop on COCO benchmark.", "year": 2023},
        {"title": "Contrastive Learning for Visual Representation in Remote Sensing", "abstract": "This study applies contrastive self-supervised learning to remote sensing image analysis. We design augmentation strategies specific to satellite imagery and learn representations useful for land cover classification, change detection, and object counting. Our pre-trained models transfer effectively to downstream tasks with limited labeled data.", "year": 2024},
        {"title": "Transformer-Based Time Series Forecasting for Energy Demand Prediction", "abstract": "We adapt transformer architectures for multi-horizon time series forecasting of energy demand. Our model captures long-range temporal dependencies and incorporates external variables such as weather and calendar features. Evaluations on real utility datasets show improvements over LSTM and traditional statistical methods.", "year": 2023},
        {"title": "Adversarial Robustness in Deep Neural Networks: Attacks and Defenses", "abstract": "This comprehensive study examines adversarial attacks on deep neural networks and evaluates defense mechanisms. We benchmark FGSM, PGD, and C&W attacks against adversarial training, input preprocessing, and certified defenses. Our analysis reveals trade-offs between robustness and clean accuracy across image classification tasks.", "year": 2024},
        {"title": "Few-Shot Learning for Rare Disease Diagnosis from Clinical Text", "abstract": "We develop a few-shot learning approach for diagnosing rare diseases from electronic health records and clinical notes. Using prototypical networks with domain-specific embeddings, our system can identify rare conditions with as few as 5 example cases. Clinical validation demonstrates practical utility in pediatric rare disease screening.", "year": 2023},
        {"title": "Deep Reinforcement Learning for Robotic Manipulation Tasks", "abstract": "This paper presents a deep reinforcement learning framework for training robotic arms to perform complex manipulation tasks. We use sim-to-real transfer with domain randomization to bridge the gap between simulation and physical hardware. Our agent learns to grasp, stack, and sort objects of varying shapes and sizes.", "year": 2024},
        {"title": "Diffusion Models for High-Resolution Image Synthesis", "abstract": "We explore denoising diffusion probabilistic models for generating high-resolution photorealistic images. Our architecture introduces a cascaded generation pipeline that progressively upscales images while maintaining coherent global structure and fine details. Quantitative evaluations on ImageNet demonstrate FID scores competitive with state-of-the-art GANs.", "year": 2024},
    ]

    db = SessionLocal()
    print("Loading embedding model (all-MiniLM-L6-v2)...")
    model = SentenceTransformer('all-MiniLM-L6-v2')

    papers_added = 0
    for p in sample_papers:
        existing = db.query(models.ResearchPaper).filter(models.ResearchPaper.title == p["title"]).first()
        if not existing:
            embedding = model.encode(p["abstract"]).tolist()
            paper = models.ResearchPaper(
                title=p["title"],
                abstract=p["abstract"],
                year=p["year"],
                metadata_json={"source": "synthetic", "authors": ["LibraAI Research Team"]},
                embedding=embedding
            )
            db.add(paper)
            papers_added += 1

    db.commit()
    final_count = db.query(models.ResearchPaper).count()
    db.close()
    print(f"Successfully seeded {papers_added} synthetic papers. Total papers in DB: {final_count}.")

def seed_all():
    print("--- 1. Seeding Users ---")
    seed_users()
    print("\n--- 2. Seeding Books Catalog & Copies ---")
    seed_books()
    print("\n--- 3. Seeding Research Papers & Embeddings ---")
    seed_arxiv_data(100)
    print("\nDatabase seeding completed successfully!")

if __name__ == "__main__":
    seed_all()
