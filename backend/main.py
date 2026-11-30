from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from database import engine
import models
import threading
import logging

logger = logging.getLogger("libraai")

# Create database tables
models.Base.metadata.create_all(bind=engine)

def _prewarm_embedder():
    """Load the sentence-transformer model in a background thread so the
    first /papers/search request is instant instead of cold-loading."""
    try:
        from routers.papers import get_embedder
        get_embedder()
        logger.info("Embedder pre-warmed successfully.")
    except Exception as e:
        logger.warning(f"Embedder pre-warm skipped: {e}")

# Start pre-warm in background thread immediately at import time
threading.Thread(target=_prewarm_embedder, daemon=True).start()

app = FastAPI(
    title="LibraAI API",
    description="Intelligent Library & Research Knowledge Management System API",
    version="2.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

from routers import auth, books, papers, circulation, recommendations, analytics

app.include_router(auth.router)
app.include_router(books.router)
app.include_router(papers.router)
app.include_router(circulation.router)
app.include_router(recommendations.router)
app.include_router(analytics.router)

@app.get("/")
def read_root():
    return {
        "name": "LibraAI API",
        "status": "online",
        "version": "2.0.0",
        "message": "Welcome to LibraAI - Intelligent Library & Research Knowledge Management System"
    }
