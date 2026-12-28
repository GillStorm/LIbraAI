"""
Milestone 2: Idempotent Knowledge Domain Seed & Deterministic Resource Mapper.

- Seeds the 12 initial academic KnowledgeDomain records (extensible; never
  overwrites existing custom domains).
- Maps existing Books and ResearchPapers to KnowledgeDomains using transparent,
  deterministic keyword/phrase/category/topic rules.
- Never inspects author names, never treats placeholder abstracts
  ("Uploaded research paper: ...") as real abstracts, and ignores hardcoded
  ingestion boilerplate topics on placeholder uploads.
- Writes uncertain matches below MIN_RELEVANCE_THRESHOLD to the console review
  report instead of inserting them silently.
- Marks all automated mappings as review_status='PENDING_REVIEW' so authorized
  administrators can review, approve, reject, or adjust them.
- Never overwrites ADMIN assignments or APPROVED/REJECTED review decisions.

Usage:
  python domain_seed.py --dry-run
  python domain_seed.py --apply
  python domain_seed.py --dry-run --db-url sqlite:///path/to/copy.db
"""

import argparse
import re
import sys
from collections import defaultdict
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from sqlalchemy import create_engine, func
from sqlalchemy.orm import Session, sessionmaker, selectinload

BASE_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(BASE_DIR))

import models
from database import engine as default_engine

# Automated mappings below this threshold are withheld and logged for review.
MIN_RELEVANCE_THRESHOLD = 0.35

# The 12 initial academic domains (not a hard limit on future domain creation).
INITIAL_DOMAINS: List[Dict[str, str]] = [
    {
        "domain_name": "Artificial Intelligence",
        "description": "Foundations of intelligent agents, reasoning, planning, search, reinforcement learning, explainability, and knowledge representation.",
    },
    {
        "domain_name": "Machine Learning",
        "description": "Statistical learning theory, supervised and unsupervised learning, Bayesian inference, active learning, meta-learning, and generalization.",
    },
    {
        "domain_name": "Deep Learning",
        "description": "Deep neural network architectures, optimization, representation learning, generative models, and theoretical foundations of deep models.",
    },
    {
        "domain_name": "Computer Vision",
        "description": "Visual perception, image enhancement, object detection, segmentation, medical imaging, saliency, and visual representation learning.",
    },
    {
        "domain_name": "Natural Language Processing",
        "description": "Computational linguistics, dialogue systems, text generation, information and relation extraction, and language modeling.",
    },
    {
        "domain_name": "Database Systems",
        "description": "Relational and distributed databases, storage engines, query optimization, transaction processing, and data-intensive architectures.",
    },
    {
        "domain_name": "Data Science",
        "description": "Data analysis, forecasting, recommender systems, exploratory modeling, geospatial analytics, and domain-driven statistical inference.",
    },
    {
        "domain_name": "Cybersecurity",
        "description": "Malware analysis, adversarial robustness, privacy-preserving defenses, threat detection, and security of computing and AI systems.",
    },
    {
        "domain_name": "Cloud Computing",
        "description": "Distributed cloud infrastructure, virtualization, container orchestration, serverless computing, and scalable cloud-native services.",
    },
    {
        "domain_name": "Robotics",
        "description": "Autonomous navigation, robotic manipulation, continuous control, embodied agents, and perception-action loops for physical systems.",
    },
    {
        "domain_name": "Software Engineering",
        "description": "Software architecture, libraries and developer tooling, testing, user interface engineering, maintainability, and development lifecycle.",
    },
    {
        "domain_name": "Internet of Things",
        "description": "Embedded and edge computing, resource-constrained on-device inference, sensor networks, and connected cyber-physical devices.",
    },
]

# Deterministic weighted rules. Regexes use word boundaries and never run on author names.
# Weights:
#   title:    strong=0.45, moderate=0.30
#   text:     strong=0.30, moderate=0.18  (abstract / description)
#   metadata: strong=0.35, moderate=0.20  (curated research_topics / extracted keywords)
#   category: exact normalized Category.name match = 0.70
DOMAIN_RULES: Dict[str, Dict] = {
    "Artificial Intelligence": {
        "categories": ["artificial intelligence"],
        "strong": [
            r"artificial intelligence",
            r"reinforcement learning",
            r"intelligent agents?",
            r"multi-agent",
            r"explainable (?:ai|deep learning|artificial)",
            r"knowledge representation",
            r"decision[- ]making",
            r"pomdps?",
            r"deep q-network",
            r"planning and reasoning",
        ],
        "moderate": [
            r"autonomous agents?",
            r"interpretable (?:ai|deep learning|models?)",
            r"markov decision",
            r"evolutionary methods?",
            r"curriculum learning",
            r"knowledge-guided",
            r"heuristic search",
        ],
    },
    "Machine Learning": {
        "categories": ["machine learning"],
        "strong": [
            r"machine learning",
            r"active learning",
            r"meta-learning",
            r"transfer learning",
            r"contrastive learning",
            r"federated learning",
            r"semi-supervised",
            r"self-supervised",
            r"gaussian process(?:es)?",
            r"bayesian (?:inference|optimization|deep|active|multi-target)",
            r"uncertainty estimation",
            r"model selection",
            r"label noise",
        ],
        "moderate": [
            r"generalization",
            r"classification",
            r"regulariz(?:ed|ation)",
            r"probabilistic (?:framework|inference)",
            r"anomaly detection",
            r"metric learning",
            r"empirical bayes",
            r"training samples?",
            r"loss function",
            r"inverse problems?",
            r"domain randomization",
            r"class imbalance",
        ],
    },
    "Deep Learning": {
        "categories": ["deep learning"],
        "strong": [
            r"deep learning",
            r"deep neural networks?",
            r"deep neural models?",
            r"deep convolutional",
            r"deep reinforcement learning",
            r"deep generative",
            r"deep bayesian",
            r"deep metric learning",
            r"graph neural networks?",
            r"generative adversarial networks?",
            r"diffusion models?",
            r"vision transformers?",
            r"convolutional neural networks?",
            r"neural networks?",
            r"backpropagation",
            r"deep q-network",
        ],
        "moderate": [
            r"deep networks?",
            r"representation learning",
            r"deep representations?",
            r"autoencoders?",
            r"transformers?",
            r"gans?",
            r"cnns?",
            r"lstms?",
            r"gradient descent",
            r"learning rate",
            r"memorization",
            r"admm",
            r"neural optimization",
            r"direct feedback alignment",
            r"deepal",
            r"scaling law",
        ],
    },
    "Computer Vision": {
        "categories": ["computer vision"],
        "strong": [
            r"computer vision",
            r"object detectors?",
            r"object detection",
            r"image segmentation",
            r"medical imaging",
            r"image enhancement",
            r"image restoration",
            r"image retargeting",
            r"image synthesis",
            r"ct imaging",
            r"photoacoustic imaging",
            r"saliency",
            r"visual representation",
            r"food recognition",
            r"map images?",
            r"cancer tissue",
        ],
        "moderate": [
            r"single image",
            r"images?",
            r"imaging",
            r"video understanding",
            r"optical flow",
            r"visual",
            r"pixel",
            r"detection and tracking",
            r"histopatholog",
            r"x-ray",
            r"mri",
        ],
    },
    "Natural Language Processing": {
        "categories": ["natural language processing", "nlp"],
        "strong": [
            r"natural language processing",
            r"dialogue systems?",
            r"dialogue management",
            r"relation extraction",
            r"generating text",
            r"text generation",
            r"sequence[- ]to[- ]sequence",
            r"machine translation",
            r"question answering",
            r"sentiment analysis",
            r"named entity recognition",
            r"text summarization",
            r"language models?",
        ],
        "moderate": [
            r"nlp",
            r"corpus",
            r"textual",
            r"semantic",
            r"tokeniz",
            r"word embeddings?",
            r"clinical text",
            r"speech recognition",
        ],
    },
    "Database Systems": {
        "categories": ["database systems", "databases", "database"],
        "strong": [
            r"database systems?",
            r"relational database",
            r"distributed database",
            r"data-intensive applications?",
            r"query optimization",
            r"transaction processing",
            r"acid transactions?",
            r"sql",
            r"nosql",
            r"storage engines?",
            r"database indexing",
        ],
        "moderate": [
            r"databases?",
            r"dbms",
            r"replication",
            r"sharding",
            r"distributed storage",
            r"schema",
            r"consistency models?",
        ],
    },
    "Data Science": {
        "categories": ["data science"],
        "strong": [
            r"data science",
            r"data analysis",
            r"data streams?",
            r"recommender systems?",
            r"geospatial data",
            r"price elasticity",
            r"limit order books?",
            r"time series forecasting",
            r"exploratory data",
            r"data mining",
            r"statistical inference",
        ],
        "moderate": [
            r"forecasting",
            r"analytics",
            r"predictive model",
            r"air pollution",
            r"ecology",
            r"dataset",
            r"tabular data",
            r"feature engineering",
            r"data-driven",
            r"disparate impact",
        ],
    },
    "Cybersecurity": {
        "categories": ["cybersecurity", "security", "information security"],
        "strong": [
            r"cybersecurity",
            r"malware classification",
            r"malware detection",
            r"adversarial attacks?",
            r"adversarial robustness",
            r"adversarial analysis",
            r"label-flipping",
            r"intrusion detection",
            r"cryptograph",
            r"privacy-preserving",
            r"vulnerability",
            r"poisoning attacks?",
        ],
        "moderate": [
            r"malware",
            r"security",
            r"attack(?:s|er)?",
            r"threat",
            r"encryption",
            r"authentication",
            r"robustness",
        ],
    },
    "Cloud Computing": {
        "categories": ["cloud computing"],
        "strong": [
            r"cloud computing",
            r"cloud-native",
            r"kubernetes",
            r"serverless",
            r"virtual machines?",
            r"cloud infrastructure",
            r"container orchestration",
            r"microservices?",
            r"distributed cloud",
        ],
        "moderate": [
            r"cloud platform",
            r"cloud services?",
            r"auto-scaling",
            r"load balancing",
            r"multi-tenant",
            r"cluster scheduling",
        ],
    },
    "Robotics": {
        "categories": ["robotics"],
        "strong": [
            r"robotics?",
            r"robots?",
            r"autonomous driving",
            r"autonomous vehicles?",
            r"robotic manipulation",
            r"continuous control",
            r"motion planning",
            r"self-driving",
            r"human-robot",
        ],
        "moderate": [
            r"embodied agents?",
            r"autonomous navigation",
            r"control polic(?:y|ies)",
            r"trajectory",
            r"actuators?",
            r"kinematics",
            r"sim-to-real",
        ],
    },
    "Software Engineering": {
        "categories": ["software engineering"],
        "strong": [
            r"software engineering",
            r"user interface \(?ui\)? design",
            r"ui design",
            r"software architecture",
            r"software testing",
            r"code generation",
            r"version control",
            r"agile development",
            r"continuous integration",
            r"open-source library",
            r"python library",
        ],
        "moderate": [
            r"reinforcement learning library",
            r"software library",
            r"software framework",
            r"codebase",
            r"developer",
            r"debugging",
            r"api design",
            r"design patterns?",
            r"maintainability",
            r"usability",
        ],
    },
    "Internet of Things": {
        "categories": ["internet of things", "iot", "embedded systems"],
        "strong": [
            r"internet of things",
            r"embedded systems?",
            r"edge computing",
            r"edge devices?",
            r"on-device",
            r"sensor networks?",
            r"iot devices?",
            r"human activity recognition",
            r"wearable",
            r"microcontrollers?",
        ],
        "moderate": [
            r"resource-constrained",
            r"real-time deployment",
            r"small-scale deep learning",
            r"low-power",
            r"sensors?",
            r"energy consumption",
            r"mobile devices?",
            r"embedded",
            r"\biot\b",
        ],
    },
}

PLACEHOLDER_ABSTRACT_RE = re.compile(r"^uploaded research paper\s*:", re.IGNORECASE)
HARDCODED_INGESTION_TOPICS = {"deep learning", "artificial intelligence"}

# Compile regexes once for performance and determinism
_COMPILED_RULES: Dict[str, Dict] = {}
for _dom, _cfg in DOMAIN_RULES.items():
    _COMPILED_RULES[_dom] = {
        "categories": {c.lower().strip() for c in _cfg.get("categories", [])},
        "strong": [(p, re.compile(rf"\b(?:{p})\b", re.IGNORECASE)) for p in _cfg.get("strong", [])],
        "moderate": [(p, re.compile(rf"\b(?:{p})\b", re.IGNORECASE)) for p in _cfg.get("moderate", [])],
    }


def _clean_text(value: Optional[str]) -> str:
    if not value:
        return ""
    return re.sub(r"\s+", " ", value).strip()


def _is_placeholder_abstract(text: str) -> bool:
    cleaned = _clean_text(text)
    return len(cleaned) < 20 or bool(PLACEHOLDER_ABSTRACT_RE.match(cleaned))


def _score_domain_signals(
    domain_name: str,
    title: str,
    body_text: str,
    keywords_text: str,
    topics_text: str,
    category_name: str = "",
) -> Tuple[float, str, List[str]]:
    """Return (score in [0, 1], assignment_source, matched_evidence)."""
    rules = _COMPILED_RULES[domain_name]
    score = 0.0
    evidence: List[str] = []
    used_category = False
    used_topic = False
    used_rule = False

    if category_name and category_name.lower().strip() in rules["categories"]:
        score += 0.70
        evidence.append(f"category:{category_name}")
        used_category = True

    seen_patterns = set()

    for label, text_val, w_strong, w_mod, source_kind in [
        ("title", title, 0.45, 0.30, "RULE"),
        ("topic", topics_text, 0.35, 0.20, "TOPIC"),
        ("keyword", keywords_text, 0.35, 0.20, "RULE"),
        ("text", body_text, 0.30, 0.18, "RULE"),
    ]:
        if not text_val:
            continue
        for pat_str, regex in rules["strong"]:
            if pat_str not in seen_patterns and regex.search(text_val):
                score += w_strong
                seen_patterns.add(pat_str)
                evidence.append(f"{label}:{pat_str}")
                if source_kind == "TOPIC":
                    used_topic = True
                else:
                    used_rule = True
        for pat_str, regex in rules["moderate"]:
            if pat_str not in seen_patterns and regex.search(text_val):
                score += w_mod
                seen_patterns.add(pat_str)
                evidence.append(f"{label}:{pat_str}")
                if source_kind == "TOPIC":
                    used_topic = True
                else:
                    used_rule = True

    # Ensure single weak abstract-only mention stays below MIN_RELEVANCE_THRESHOLD
    score = round(min(1.0, score), 4)
    if used_category:
        source = "CATEGORY"
    elif used_topic and not used_rule:
        source = "TOPIC"
    else:
        source = "RULE"
    return score, source, evidence


def seed_knowledge_domains(session: Session, dry_run: bool = True) -> Tuple[Dict[str, models.KnowledgeDomain], List[str]]:
    """Idempotently seed the 12 initial domains without overwriting customized rows."""
    existing_all = session.query(models.KnowledgeDomain).all()
    by_lower: Dict[str, models.KnowledgeDomain] = {
        d.domain_name.strip().lower(): d for d in existing_all
    }
    created_names: List[str] = []

    for item in INITIAL_DOMAINS:
        key = item["domain_name"].strip().lower()
        if key in by_lower:
            continue
        created_names.append(item["domain_name"])
        if not dry_run:
            dom = models.KnowledgeDomain(
                domain_name=item["domain_name"],
                description=item["description"],
                status="ACTIVE",
            )
            session.add(dom)
            session.flush()
            by_lower[key] = dom
        else:
            by_lower[key] = models.KnowledgeDomain(
                domain_id=None,
                domain_name=item["domain_name"],
                description=item["description"],
                status="ACTIVE",
            )

    domain_map = {item["domain_name"]: by_lower[item["domain_name"].strip().lower()] for item in INITIAL_DOMAINS}
    return domain_map, created_names


def classify_book(book: models.Book) -> Tuple[List[dict], List[dict]]:
    """Return (accepted_matches, uncertain_candidates) for a Book."""
    title = _clean_text(book.title)
    description = _clean_text(book.description)
    category_name = _clean_text(book.category.name) if book.category else ""

    accepted = []
    uncertain = []
    for dom_name in _COMPILED_RULES:
        score, source, evidence = _score_domain_signals(
            dom_name,
            title=title,
            body_text=description,
            keywords_text="",
            topics_text="",
            category_name=category_name,
        )
        if score <= 0.0:
            continue
        entry = {
            "domain_name": dom_name,
            "score": score,
            "source": source,
            "evidence": evidence,
        }
        if score >= MIN_RELEVANCE_THRESHOLD:
            accepted.append(entry)
        else:
            uncertain.append(entry)

    accepted.sort(key=lambda x: (-x["score"], x["domain_name"]))
    uncertain.sort(key=lambda x: (-x["score"], x["domain_name"]))
    return accepted, uncertain


def classify_paper(paper: models.ResearchPaper) -> Tuple[List[dict], List[dict]]:
    """Return (accepted_matches, uncertain_candidates) for a ResearchPaper."""
    title = _clean_text(paper.title)
    raw_abstract = _clean_text(paper.abstract)
    placeholder = _is_placeholder_abstract(raw_abstract)
    body_text = "" if placeholder else raw_abstract

    # Curated relational topics (always trusted)
    curated_topics = [t.name for t in (paper.topics or []) if t and t.name]

    # Document metadata extracted during PDF upload
    dm_keywords: List[str] = []
    dm_topics: List[str] = []
    if paper.document_metadata:
        if isinstance(paper.document_metadata.keywords, list):
            dm_keywords = [str(k) for k in paper.document_metadata.keywords if isinstance(k, str)]
        if isinstance(paper.document_metadata.topics, list):
            raw_dm_topics = [str(t) for t in paper.document_metadata.topics if isinstance(t, str)]
            # Avoid trusting hardcoded default ingestion tags on placeholder uploads
            if placeholder and {t.lower().strip() for t in raw_dm_topics}.issubset(HARDCODED_INGESTION_TOPICS):
                dm_topics = []
            else:
                dm_topics = raw_dm_topics

    # If the paper has a placeholder abstract and only single-token unranked upload keywords,
    # omit keywords from automated mapping so we do not falsely classify uncertain uploads.
    keywords_text = "" if placeholder else " ".join(dm_keywords)
    topics_text = " ".join(curated_topics + dm_topics)

    accepted = []
    uncertain = []
    for dom_name in _COMPILED_RULES:
        score, source, evidence = _score_domain_signals(
            dom_name,
            title=title,
            body_text=body_text,
            keywords_text=keywords_text,
            topics_text=topics_text,
        )
        if score <= 0.0:
            continue
        entry = {
            "domain_name": dom_name,
            "score": score,
            "source": source,
            "evidence": evidence,
        }
        if score >= MIN_RELEVANCE_THRESHOLD:
            accepted.append(entry)
        else:
            uncertain.append(entry)

    accepted.sort(key=lambda x: (-x["score"], x["domain_name"]))
    uncertain.sort(key=lambda x: (-x["score"], x["domain_name"]))
    return accepted, uncertain


def run_domain_seed_and_map(target_engine=None, dry_run: bool = True) -> dict:
    eng = target_engine or default_engine
    SessionLocal = sessionmaker(bind=eng)
    session = SessionLocal()

    try:
        domain_map, created_domains = seed_knowledge_domains(session, dry_run=dry_run)

        books = (
            session.query(models.Book)
            .options(selectinload(models.Book.category))
            .order_by(models.Book.id)
            .all()
        )
        papers = (
            session.query(models.ResearchPaper)
            .options(
                selectinload(models.ResearchPaper.topics),
                selectinload(models.ResearchPaper.document_metadata),
            )
            .order_by(models.ResearchPaper.id)
            .all()
        )

        # Preload existing mappings to preserve ADMIN/APPROVED/REJECTED decisions & ensure idempotency
        existing_book_links = {
            (lnk.book_id, lnk.domain_id): lnk for lnk in session.query(models.BookDomain).all()
        }
        existing_paper_links = {
            (lnk.paper_id, lnk.domain_id): lnk for lnk in session.query(models.PaperDomain).all()
        }

        report = {
            "dry_run": dry_run,
            "domains_created": created_domains,
            "book_links_created": 0,
            "book_links_skipped_existing": 0,
            "paper_links_created": 0,
            "paper_links_skipped_existing": 0,
            "book_mappings": [],
            "unmapped_books": [],
            "unmapped_papers": [],
            "uncertain_paper_count": 0,
            "domain_book_counts": defaultdict(int),
            "domain_paper_counts": defaultdict(int),
        }

        for book in books:
            accepted, uncertain = classify_book(book)
            report["book_mappings"].append({
                "book_id": book.id,
                "title": book.title,
                "category": book.category.name if book.category else None,
                "accepted": accepted,
                "uncertain": uncertain,
            })
            if not accepted:
                report["unmapped_books"].append((book.id, book.title, book.category.name if book.category else None))
            for match in accepted:
                dom = domain_map[match["domain_name"]]
                report["domain_book_counts"][match["domain_name"]] += 1
                key = (book.id, dom.domain_id) if dom.domain_id is not None else None
                if key and key in existing_book_links:
                    report["book_links_skipped_existing"] += 1
                    continue
                report["book_links_created"] += 1
                if not dry_run:
                    session.add(
                        models.BookDomain(
                            book_id=book.id,
                            domain_id=dom.domain_id,
                            relevance_score=match["score"],
                            assignment_source=match["source"],
                            review_status="PENDING_REVIEW",
                        )
                    )

        for paper in papers:
            accepted, uncertain = classify_paper(paper)
            if uncertain:
                report["uncertain_paper_count"] += 1
            if not accepted:
                report["unmapped_papers"].append({
                    "paper_id": paper.id,
                    "title": paper.title,
                    "placeholder_abstract": _is_placeholder_abstract(_clean_text(paper.abstract)),
                    "uncertain": uncertain,
                })
            for match in accepted:
                dom = domain_map[match["domain_name"]]
                report["domain_paper_counts"][match["domain_name"]] += 1
                key = (paper.id, dom.domain_id) if dom.domain_id is not None else None
                if key and key in existing_paper_links:
                    report["paper_links_skipped_existing"] += 1
                    continue
                report["paper_links_created"] += 1
                if not dry_run:
                    session.add(
                        models.PaperDomain(
                            paper_id=paper.id,
                            domain_id=dom.domain_id,
                            relevance_score=match["score"],
                            assignment_source=match["source"],
                            review_status="PENDING_REVIEW",
                        )
                    )

        if dry_run:
            session.rollback()
        else:
            session.commit()

        return report
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()


def print_report(report: dict):
    mode = "DRY-RUN (no writes)" if report["dry_run"] else "APPLIED (committed)"
    print(f"\n================ DOMAIN SEED & MAPPER [{mode}] ================")
    print(f"Domains created: {len(report['domains_created'])} -> {report['domains_created']}")
    print(
        f"Book links:  created={report['book_links_created']}, "
        f"skipped_existing={report['book_links_skipped_existing']}"
    )
    print(
        f"Paper links: created={report['paper_links_created']}, "
        f"skipped_existing={report['paper_links_skipped_existing']}"
    )
    print("\n--- Counts by Domain (Rule Output) ---")
    for item in INITIAL_DOMAINS:
        name = item["domain_name"]
        print(
            f"  {name:30s} | books={report['domain_book_counts'][name]:2d} "
            f"| papers={report['domain_paper_counts'][name]:3d}"
        )

    print("\n--- Book Classification Detail ---")
    for bm in report["book_mappings"]:
        print(f"  Book {bm['book_id']}: {bm['title']} [Category: {bm['category']}]")
        if bm["accepted"]:
            for m in bm["accepted"]:
                print(f"    + {m['domain_name']} (score={m['score']}, src={m['source']}, ev={m['evidence']})")
        else:
            print("    ! UNMAPPED (needs admin review)")
        for u in bm["uncertain"]:
            print(f"    ? withheld {u['domain_name']} (score={u['score']}, ev={u['evidence']})")

    print(f"\n--- Unmapped Books: {len(report['unmapped_books'])} ---")
    for bid, title, cat in report["unmapped_books"]:
        print(f"  Book {bid}: {title} (Category: {cat})")

    print(f"\n--- Unmapped Papers: {len(report['unmapped_papers'])} (papers with any withheld < {MIN_RELEVANCE_THRESHOLD}: {report['uncertain_paper_count']}) ---")
    for up in report["unmapped_papers"]:
        flag = " [PLACEHOLDER ABSTRACT]" if up["placeholder_abstract"] else ""
        print(f"  Paper {up['paper_id']:3d}: {up['title'][:85]}{flag}")
        for u in up["uncertain"][:3]:
            print(f"      ? withheld {u['domain_name']} (score={u['score']}, ev={u['evidence']})")


def main():
    parser = argparse.ArgumentParser(description="Seed initial knowledge domains and map books/papers.")
    mode_group = parser.add_mutually_exclusive_group(required=True)
    mode_group.add_argument("--dry-run", action="store_true", help="Inspect proposed mappings without modifying the DB.")
    mode_group.add_argument("--apply", action="store_true", help="Commit new domains and pending-review mappings.")
    parser.add_argument("--db-url", default=None, help="Optional database URL (defaults to DATABASE_URL from .env).")
    args = parser.parse_args()

    target_engine = None
    if args.db_url:
        connect_args = {"check_same_thread": False} if args.db_url.startswith("sqlite") else {}
        target_engine = create_engine(args.db_url, connect_args=connect_args)

    report = run_domain_seed_and_map(target_engine=target_engine, dry_run=args.dry_run)
    print_report(report)


if __name__ == "__main__":
    main()
