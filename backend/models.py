from sqlalchemy import (
    Column, Integer, String, Boolean, ForeignKey, DateTime, Float, Table, JSON, Text, CheckConstraint, UniqueConstraint
)
from sqlalchemy.orm import declarative_base, relationship
from sqlalchemy.types import TypeDecorator
from datetime import datetime

Base = declarative_base()

# Dialect-aware Vector Type
try:
    from pgvector.sqlalchemy import Vector
    PGVECTOR_AVAILABLE = True
except ImportError:
    PGVECTOR_AVAILABLE = False

class VectorType(TypeDecorator):
    """
    Dialect-aware vector type.
    In PostgreSQL, uses pgvector.sqlalchemy.Vector(dim) when pgvector is installed.
    In SQLite or environments without pgvector, stores as a standard JSON array.
    """
    impl = JSON
    cache_ok = True

    def __init__(self, dim=384, *args, **kwargs):
        self.dim = dim
        super().__init__(*args, **kwargs)

    def load_dialect_impl(self, dialect):
        if dialect.name == "postgresql" and PGVECTOR_AVAILABLE:
            return dialect.type_descriptor(Vector(self.dim))
        return dialect.type_descriptor(JSON())

# Many-to-Many for Book Authors
book_authors_association = Table(
    'book_authors', Base.metadata,
    Column('book_id', Integer, ForeignKey('books.id', ondelete='CASCADE'), primary_key=True),
    Column('author_id', Integer, ForeignKey('authors.id', ondelete='CASCADE'), primary_key=True)
)

# Many-to-Many for Paper Topics
paper_topics_association = Table(
    'paper_topics', Base.metadata,
    Column('paper_id', Integer, ForeignKey('research_papers.id', ondelete='CASCADE'), primary_key=True),
    Column('topic_id', Integer, ForeignKey('research_topics.id', ondelete='CASCADE'), primary_key=True)
)


class Role(Base):
    __tablename__ = "roles"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, unique=True, index=True, nullable=False)
    description = Column(String, nullable=True)

    users = relationship("User", back_populates="role_obj")


class User(Base):
    __tablename__ = "users"
    
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, index=True, nullable=False)
    email = Column(String, unique=True, index=True, nullable=False)
    hashed_password = Column(String, nullable=False)
    role = Column(String, default="student") # student, faculty, librarian, admin
    role_id = Column(Integer, ForeignKey("roles.id"), nullable=True)
    department = Column(String, nullable=True)
    phone = Column(String, nullable=True)
    join_date = Column(DateTime, default=datetime.utcnow)
    status = Column(String, default="active") # active, suspended, inactive

    role_obj = relationship("Role", back_populates="users")
    borrow_transactions = relationship("BorrowTransaction", back_populates="student")
    uploaded_papers = relationship("ResearchPaper", back_populates="uploader")
    reservations = relationship("Reservation", back_populates="user")
    fines = relationship("Fine", back_populates="user")
    interests = relationship("UserInterest", back_populates="user")
    interactions = relationship("PaperInteraction", back_populates="user")
    recommendations = relationship("Recommendation", back_populates="user")
    led_projects = relationship("ResearchProject", back_populates="lead_user")


class Category(Base):
    __tablename__ = "categories"
    
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, unique=True, index=True, nullable=False)
    description = Column(String, nullable=True)
    
    books = relationship("Book", back_populates="category")


class Author(Base):
    __tablename__ = "authors"
    
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, index=True, nullable=False)
    email = Column(String, nullable=True)
    bio = Column(Text, nullable=True)
    
    books = relationship("Book", secondary=book_authors_association, back_populates="authors")
    paper_links = relationship("PaperAuthor", back_populates="author")


class Book(Base):
    __tablename__ = "books"
    
    id = Column(Integer, primary_key=True, index=True)
    title = Column(String, index=True, nullable=False)
    year = Column(Integer, nullable=False)
    isbn = Column(String, unique=True, index=True, nullable=True)
    publisher = Column(String, nullable=True)
    edition = Column(String, nullable=True)
    description = Column(Text, nullable=True)
    is_active = Column(Boolean, default=True)
    category_id = Column(Integer, ForeignKey("categories.id"))
    
    category = relationship("Category", back_populates="books")
    authors = relationship("Author", secondary=book_authors_association, back_populates="books")
    copies = relationship("BookCopy", back_populates="book", cascade="all, delete-orphan")
    reservations = relationship("Reservation", back_populates="book", cascade="all, delete-orphan")
    recommendations = relationship("Recommendation", back_populates="book")


class BookCopy(Base):
    __tablename__ = "book_copies"
    
    id = Column(Integer, primary_key=True, index=True)
    book_id = Column(Integer, ForeignKey("books.id", ondelete="CASCADE"), nullable=False)
    barcode = Column(String, unique=True, index=True, nullable=True)
    available = Column(Boolean, default=True)
    status = Column(String, default="AVAILABLE") # AVAILABLE, BORROWED, MAINTENANCE, LOST
    location = Column(String, nullable=True) # e.g. Shelf A-3, Floor 2
    
    book = relationship("Book", back_populates="copies")
    transactions = relationship("BorrowTransaction", back_populates="copy")


class BorrowTransaction(Base):
    __tablename__ = "borrow_transactions"
    
    id = Column(Integer, primary_key=True, index=True)
    student_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    copy_id = Column(Integer, ForeignKey("book_copies.id"), nullable=False)
    borrow_date = Column(DateTime, default=datetime.utcnow, nullable=False)
    due_date = Column(DateTime, nullable=False)
    return_date = Column(DateTime, nullable=True)
    status = Column(String, default="BORROWED") # BORROWED, RETURNED, OVERDUE
    fine = Column(Float, default=0.0)
    
    student = relationship("User", back_populates="borrow_transactions")
    copy = relationship("BookCopy", back_populates="transactions")
    fine_records = relationship("Fine", back_populates="transaction")


class Fine(Base):
    __tablename__ = "fines"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    transaction_id = Column(Integer, ForeignKey("borrow_transactions.id"), nullable=True)
    amount = Column(Float, default=0.0, nullable=False)
    reason = Column(String, default="Overdue return")
    issue_date = Column(DateTime, default=datetime.utcnow, nullable=False)
    paid_date = Column(DateTime, nullable=True)
    status = Column(String, default="UNPAID") # UNPAID, PAID, WAIVED

    user = relationship("User", back_populates="fines")
    transaction = relationship("BorrowTransaction", back_populates="fine_records")


class Reservation(Base):
    __tablename__ = "reservations"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    book_id = Column(Integer, ForeignKey("books.id", ondelete="CASCADE"), nullable=False)
    reservation_date = Column(DateTime, default=datetime.utcnow, nullable=False)
    expiry_date = Column(DateTime, nullable=True)
    status = Column(String, default="PENDING") # PENDING, FULFILLED, CANCELLED, EXPIRED

    user = relationship("User", back_populates="reservations")
    book = relationship("Book", back_populates="reservations")


class ResearchDomain(Base):
    __tablename__ = "research_domains"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, unique=True, index=True, nullable=False)
    description = Column(Text, nullable=True)

    topics = relationship("ResearchTopic", back_populates="domain")
    papers = relationship("ResearchPaper", back_populates="domain")


class ResearchTopic(Base):
    __tablename__ = "research_topics"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, index=True, nullable=False)
    description = Column(Text, nullable=True)
    domain_id = Column(Integer, ForeignKey("research_domains.id", ondelete="SET NULL"), nullable=True)

    domain = relationship("ResearchDomain", back_populates="topics")
    papers = relationship("ResearchPaper", secondary=paper_topics_association, back_populates="topics")


class PaperAuthor(Base):
    __tablename__ = "paper_authors"

    paper_id = Column(Integer, ForeignKey("research_papers.id", ondelete="CASCADE"), primary_key=True)
    author_id = Column(Integer, ForeignKey("authors.id", ondelete="CASCADE"), primary_key=True)
    role = Column(String, default="Primary Author") # Primary Author, Co-Author, Corresponding Author

    paper = relationship("ResearchPaper", back_populates="author_links")
    author = relationship("Author", back_populates="paper_links")


class ResearchPaper(Base):
    __tablename__ = "research_papers"
    
    id = Column(Integer, primary_key=True, index=True)
    title = Column(String, index=True, nullable=False)
    abstract = Column(Text, nullable=False)
    year = Column(Integer, nullable=False)
    doi = Column(String, unique=True, index=True, nullable=True)
    type = Column(String, default="Conference Paper") # Journal, Conference Paper, Preprint, Thesis
    access_level = Column(String, default="PUBLIC") # PUBLIC, CAMPUS_ONLY, RESTRICTED, METADATA_ONLY
    domain_id = Column(Integer, ForeignKey("research_domains.id", ondelete="SET NULL"), nullable=True)
    metadata_json = Column(JSON, nullable=True) # Semi-structured keywords, arXiv tags, citations
    document_url = Column(String, nullable=True)
    uploaded_by = Column(Integer, ForeignKey("users.id"), nullable=True)
    embedding = Column(VectorType(384), nullable=True)
    
    uploader = relationship("User", back_populates="uploaded_papers")
    domain = relationship("ResearchDomain", back_populates="papers")
    topics = relationship("ResearchTopic", secondary=paper_topics_association, back_populates="papers")
    author_links = relationship("PaperAuthor", back_populates="paper", cascade="all, delete-orphan")
    processing = relationship("DocumentProcessing", back_populates="paper", uselist=False, cascade="all, delete-orphan")
    documents = relationship("Document", back_populates="paper", cascade="all, delete-orphan")
    document_metadata = relationship("DocumentMetadata", back_populates="paper", uselist=False, cascade="all, delete-orphan")
    access_controls = relationship("AccessControl", back_populates="paper", cascade="all, delete-orphan")
    interactions = relationship("PaperInteraction", back_populates="paper", cascade="all, delete-orphan")
    recommendations = relationship("Recommendation", back_populates="paper")

    @property
    def keywords(self):
        return self.document_metadata.keywords if self.document_metadata and self.document_metadata.keywords else []

    @property
    def extracted_topics(self):
        return self.document_metadata.topics if self.document_metadata and self.document_metadata.topics else []

    @property
    def nlp_summary(self):
        return self.document_metadata.nlp_summary if self.document_metadata else None

    @property
    def processing_status(self):
        return self.processing.status if self.processing else "COMPLETED"


class Document(Base):
    __tablename__ = "documents"

    id = Column(Integer, primary_key=True, index=True)
    paper_id = Column(Integer, ForeignKey("research_papers.id", ondelete="CASCADE"), nullable=False)
    title = Column(String, nullable=False)
    file_path = Column(String, nullable=False)
    file_type = Column(String, default="pdf")
    upload_date = Column(DateTime, default=datetime.utcnow)
    file_size = Column(Integer, nullable=True) # size in bytes
    access_level = Column(String, default="PUBLIC") # PUBLIC, CAMPUS_ONLY, RESTRICTED, METADATA_ONLY

    paper = relationship("ResearchPaper", back_populates="documents")


class DocumentMetadata(Base):
    __tablename__ = "document_metadata"

    id = Column(Integer, primary_key=True, index=True)
    paper_id = Column(Integer, ForeignKey("research_papers.id", ondelete="CASCADE"), unique=True, nullable=False)
    keywords = Column(JSON, nullable=True)
    topics = Column(JSON, nullable=True)
    nlp_summary = Column(Text, nullable=True)
    vector_metadata = Column(JSON, nullable=True)

    paper = relationship("ResearchPaper", back_populates="document_metadata")


class AccessControl(Base):
    __tablename__ = "access_controls"

    id = Column(Integer, primary_key=True, index=True)
    paper_id = Column(Integer, ForeignKey("research_papers.id", ondelete="CASCADE"), nullable=False)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=True)
    permission_level = Column(String, default="READ") # READ, DOWNLOAD, MANAGE
    permission = Column(String, default="ALLOW") # ALLOW, DENY

    paper = relationship("ResearchPaper", back_populates="access_controls")


class DocumentProcessing(Base):
    __tablename__ = "document_processing"
    
    id = Column(Integer, primary_key=True, index=True)
    paper_id = Column(Integer, ForeignKey("research_papers.id", ondelete="CASCADE"), unique=True)
    status = Column(String, default="PENDING") # PENDING, PROCESSING, COMPLETED, FAILED
    error_message = Column(Text, nullable=True)
    
    paper = relationship("ResearchPaper", back_populates="processing")


class PaperInteraction(Base):
    __tablename__ = "paper_interactions"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    paper_id = Column(Integer, ForeignKey("research_papers.id", ondelete="CASCADE"), nullable=False)
    interaction_type = Column(String, nullable=False) # VIEW, SAVE, DOWNLOAD, CITE
    timestamp = Column(DateTime, default=datetime.utcnow, nullable=False)

    user = relationship("User", back_populates="interactions")
    paper = relationship("ResearchPaper", back_populates="interactions")


class UserInterest(Base):
    __tablename__ = "user_interests"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    topic = Column(String, nullable=False)
    keywords = Column(String, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    user = relationship("User", back_populates="interests")


class Recommendation(Base):
    __tablename__ = "recommendations"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    target_type = Column(String, nullable=False) # 'BOOK' or 'PAPER'
    book_id = Column(Integer, ForeignKey("books.id", ondelete="CASCADE"), nullable=True)
    paper_id = Column(Integer, ForeignKey("research_papers.id", ondelete="CASCADE"), nullable=True)
    score = Column(Float, nullable=False)
    reason = Column(String, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    user = relationship("User", back_populates="recommendations")
    book = relationship("Book", back_populates="recommendations")
    paper = relationship("ResearchPaper", back_populates="recommendations")

    __table_args__ = (
        CheckConstraint(
            "(target_type = 'BOOK' AND book_id IS NOT NULL AND paper_id IS NULL) OR "
            "(target_type = 'PAPER' AND paper_id IS NOT NULL AND book_id IS NULL)",
            name="check_recommendation_target"
        ),
    )


class ResearchProject(Base):
    __tablename__ = "research_projects"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String, nullable=False, index=True)
    description = Column(Text, nullable=True)
    lead_user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    status = Column(String, default="ACTIVE") # ACTIVE, ARCHIVED, COMPLETED
    created_at = Column(DateTime, default=datetime.utcnow)

    lead_user = relationship("User", back_populates="led_projects")
