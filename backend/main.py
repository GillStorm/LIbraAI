from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from database import engine
import models
import os
import threading
import logging

logger = logging.getLogger("libraai")

# Warn clearly if production runs with the dev fallback JWT secret
if os.getenv("ENVIRONMENT", "development").lower() == "production" and os.getenv("SECRET_KEY", "supersecretkey") == "supersecretkey":
    logger.warning("SECURITY WARNING: Default SECRET_KEY is active in production! Set a strong SECRET_KEY env var.")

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

_cors_raw = os.getenv("CORS_ORIGINS", "")
if _cors_raw.strip():
    _allow_origins = [o.strip() for o in _cors_raw.split(",") if o.strip()]
    _allow_credentials = "*" not in _allow_origins
else:
    _allow_origins = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:4173",
        "http://127.0.0.1:4173",
    ]
    _allow_credentials = True

app.add_middleware(
    CORSMiddleware,
    allow_origins=_allow_origins,
    allow_credentials=_allow_credentials,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    logger.exception(f"Unhandled error on {request.method} {request.url.path}: {exc}")
    return JSONResponse(
        status_code=500,
        content={"detail": f"Internal server error: {str(exc)}"},
        headers={
            "Access-Control-Allow-Origin": request.headers.get("origin", "*"),
            "Access-Control-Allow-Credentials": "true",
        },
    )

from routers import auth, books, papers, circulation, recommendations, analytics, domains, discovery, pathways

app.include_router(auth.router)
app.include_router(books.router)
app.include_router(papers.router)
app.include_router(circulation.router)
app.include_router(recommendations.router)
app.include_router(analytics.router)
app.include_router(domains.router)
app.include_router(discovery.router)
app.include_router(pathways.router)

@app.get("/")
def read_root():
    return {
        "name": "LibraAI API",
        "status": "online",
        "version": "2.0.0",
        "message": "Welcome to LibraAI - Intelligent Library & Research Knowledge Management System"
    }
