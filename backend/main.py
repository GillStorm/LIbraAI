from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from database import engine
import models

# Create database tables
models.Base.metadata.create_all(bind=engine)

app = FastAPI(
    title="LibraAI API",
    description="Intelligent Library & Research Knowledge Management System API",
    version="2.0.0"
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
