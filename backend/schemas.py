from pydantic import BaseModel, EmailStr
from typing import List, Optional
from datetime import datetime

class Token(BaseModel):
    access_token: str
    token_type: str

class TokenData(BaseModel):
    email: Optional[str] = None

class UserBase(BaseModel):
    email: EmailStr
    name: str

class UserCreate(UserBase):
    password: str

class User(UserBase):
    id: int
    role: str
    class Config:
        from_attributes = True

class CategoryBase(BaseModel):
    name: str

class Category(CategoryBase):
    id: int
    class Config:
        from_attributes = True

class AuthorBase(BaseModel):
    name: str

class Author(AuthorBase):
    id: int
    class Config:
        from_attributes = True

class BookBase(BaseModel):
    title: str
    year: int
    isbn: Optional[str] = None

class BookCreate(BookBase):
    category_id: int
    author_ids: List[int]

class Book(BookBase):
    id: int
    category: Category
    authors: List[Author]
    class Config:
        from_attributes = True

class ResearchPaperBase(BaseModel):
    title: str
    abstract: str
    year: int
    doi: Optional[str] = None

class ResearchPaper(ResearchPaperBase):
    id: int
    metadata_json: Optional[dict] = None
    document_url: Optional[str] = None
    class Config:
        from_attributes = True

class DocumentProcessing(BaseModel):
    status: str
    error_message: Optional[str] = None
    class Config:
        from_attributes = True

class PaperSimilarityResult(BaseModel):
    paper: ResearchPaper
    similarity_score: float
