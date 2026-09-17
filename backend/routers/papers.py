from fastapi import APIRouter, Depends, HTTPException, BackgroundTasks, UploadFile, File
from sqlalchemy.orm import Session
from database import get_db
from routers.auth import get_current_user
import models
import schemas
import json
import numpy as np
from sklearn.metrics.pairwise import cosine_similarity
from sentence_transformers import SentenceTransformer
import fitz # PyMuPDF

router = APIRouter(prefix="/papers", tags=["papers"])

# Lazy load model
embedder = None

def get_embedder():
    global embedder
    if embedder is None:
        embedder = SentenceTransformer('all-MiniLM-L6-v2')
    return embedder

def process_document(paper_id: int, file_path: str, db: Session):
    try:
        # Extract text
        doc = fitz.open(file_path)
        text = ""
        for page in doc:
            text += page.get_text()
            if len(text) > 3000: # limit extraction to first few pages for speed
                break
        
        # In a real app we'd extract actual keywords and topic.
        # For MVP we will just embed the first chunk of text.
        
        model = get_embedder()
        embedding = model.encode(text[:2000]).tolist()
        
        paper = db.query(models.ResearchPaper).filter(models.ResearchPaper.id == paper_id).first()
        paper.embedding = embedding
        
        processing = db.query(models.DocumentProcessing).filter(models.DocumentProcessing.paper_id == paper_id).first()
        processing.status = "COMPLETED"
        
        db.commit()
    except Exception as e:
        processing = db.query(models.DocumentProcessing).filter(models.DocumentProcessing.paper_id == paper_id).first()
        processing.status = "FAILED"
        processing.error_message = str(e)
        db.commit()

@router.get("/", response_model=list[schemas.ResearchPaper])
def get_papers(skip: int = 0, limit: int = 100, db: Session = Depends(get_db)):
    return db.query(models.ResearchPaper).offset(skip).limit(limit).all()

@router.post("/upload")
async def upload_paper(
    title: str,
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    # Save file
    file_path = f"uploads/{file.filename}"
    import os
    os.makedirs("uploads", exist_ok=True)
    with open(file_path, "wb") as buffer:
        content = await file.read()
        buffer.write(content)
        
    paper = models.ResearchPaper(
        title=title,
        uploaded_by=current_user.id,
        document_url=file_path
    )
    db.add(paper)
    db.commit()
    db.refresh(paper)
    
    processing = models.DocumentProcessing(
        paper_id=paper.id,
        status="PENDING"
    )
    db.add(processing)
    db.commit()
    
    # Process in background
    background_tasks.add_task(process_document, paper.id, file_path, db)
    
    return {"message": "Paper uploaded and processing started", "paper_id": paper.id}

@router.get("/search", response_model=list[schemas.PaperSimilarityResult])
def semantic_search(query: str, limit: int = 5, db: Session = Depends(get_db)):
    model = get_embedder()
    query_vector = model.encode(query).reshape(1, -1)
    
    papers = db.query(models.ResearchPaper).filter(models.ResearchPaper.embedding.isnot(None)).all()
    if not papers:
        return []
        
    # Extract embeddings
    embeddings = [paper.embedding for paper in papers]
    embeddings_matrix = np.array(embeddings)
    
    # Calculate similarities
    similarities = cosine_similarity(query_vector, embeddings_matrix)[0]
    
    # Sort results
    top_indices = np.argsort(similarities)[::-1][:limit]
    
    results = []
    for idx in top_indices:
        if similarities[idx] > 0.1: # Threshold
            results.append({
                "paper": papers[idx],
                "similarity_score": float(similarities[idx])
            })
            
    return results
