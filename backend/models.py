from sqlalchemy import Column, Integer, String, Boolean, ForeignKey, DateTime, Float, Table, JSON
from sqlalchemy.orm import declarative_base, relationship
from datetime import datetime

Base = declarative_base()

# Many-to-Many for Book Authors
book_authors_association = Table(
    'book_authors', Base.metadata,
    Column('book_id', Integer, ForeignKey('books.id'), primary_key=True),
    Column('author_id', Integer, ForeignKey('authors.id'), primary_key=True)
)

class User(Base):
    __tablename__ = "users"
    
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, index=True)
    email = Column(String, unique=True, index=True)
    hashed_password = Column(String)
    role = Column(String, default="student") # student, faculty, librarian

    borrow_transactions = relationship("BorrowTransaction", back_populates="student")
    uploaded_papers = relationship("ResearchPaper", back_populates="uploader")


class Category(Base):
    __tablename__ = "categories"
    
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, unique=True, index=True)
    
    books = relationship("Book", back_populates="category")


class Author(Base):
    __tablename__ = "authors"
    
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, index=True)
    
    books = relationship("Book", secondary=book_authors_association, back_populates="authors")


class Book(Base):
    __tablename__ = "books"
    
    id = Column(Integer, primary_key=True, index=True)
    title = Column(String, index=True)
    year = Column(Integer)
    isbn = Column(String, unique=True, index=True, nullable=True)
    category_id = Column(Integer, ForeignKey("categories.id"))
    
    category = relationship("Category", back_populates="books")
    authors = relationship("Author", secondary=book_authors_association, back_populates="books")
    copies = relationship("BookCopy", back_populates="book")


class BookCopy(Base):
    __tablename__ = "book_copies"
    
    id = Column(Integer, primary_key=True, index=True)
    book_id = Column(Integer, ForeignKey("books.id"))
    available = Column(Boolean, default=True)
    
    book = relationship("Book", back_populates="copies")
    transactions = relationship("BorrowTransaction", back_populates="copy")


class BorrowTransaction(Base):
    __tablename__ = "borrow_transactions"
    
    id = Column(Integer, primary_key=True, index=True)
    student_id = Column(Integer, ForeignKey("users.id"))
    copy_id = Column(Integer, ForeignKey("book_copies.id"))
    borrow_date = Column(DateTime, default=datetime.utcnow)
    due_date = Column(DateTime)
    return_date = Column(DateTime, nullable=True)
    fine = Column(Float, default=0.0)
    
    student = relationship("User", back_populates="borrow_transactions")
    copy = relationship("BookCopy", back_populates="transactions")


class ResearchPaper(Base):
    __tablename__ = "research_papers"
    
    id = Column(Integer, primary_key=True, index=True)
    title = Column(String, index=True)
    abstract = Column(String)
    year = Column(Integer)
    doi = Column(String, unique=True, index=True, nullable=True)
    metadata_json = Column(JSON) # To store semi-structured data like keywords, dynamic fields
    document_url = Column(String, nullable=True)
    uploaded_by = Column(Integer, ForeignKey("users.id"), nullable=True)
    embedding = Column(JSON) # Storing 384-dimensional vector as a JSON list for SQLite
    
    uploader = relationship("User", back_populates="uploaded_papers")
    processing = relationship("DocumentProcessing", back_populates="paper", uselist=False)


class DocumentProcessing(Base):
    __tablename__ = "document_processing"
    
    id = Column(Integer, primary_key=True, index=True)
    paper_id = Column(Integer, ForeignKey("research_papers.id"), unique=True)
    status = Column(String, default="PENDING") # PENDING, PROCESSING, COMPLETED, FAILED
    error_message = Column(String, nullable=True)
    
    paper = relationship("ResearchPaper", back_populates="processing")
