from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from database import engine
import models

# Create database tables
models.Base.metadata.create_all(bind=engine)

app = FastAPI(title="LibraAI API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

from routers import auth, books, papers

app.include_router(auth.router)
app.include_router(books.router)
app.include_router(papers.router)

@app.get("/")
def read_root():
    return {"message": "Welcome to LibraAI API"}
