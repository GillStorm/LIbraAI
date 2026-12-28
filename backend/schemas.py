from pydantic import BaseModel, EmailStr, Field, field_validator
from typing import List, Optional, Any, Literal
from datetime import datetime

# ================= AUTH & USER SCHEMAS =================
class Token(BaseModel):
    access_token: str
    token_type: str
    user_id: Optional[int] = None
    role: Optional[str] = None
    name: Optional[str] = None

class TokenData(BaseModel):
    email: Optional[str] = None

class UserBase(BaseModel):
    email: EmailStr
    name: str

class UserCreate(UserBase):
    password: str
    role: Optional[str] = "student"
    department: Optional[str] = None
    phone: Optional[str] = None

class UserUpdate(BaseModel):
    name: Optional[str] = None
    role: Optional[str] = None
    department: Optional[str] = None
    phone: Optional[str] = None
    status: Optional[str] = None

class User(UserBase):
    id: int
    role: str
    department: Optional[str] = None
    phone: Optional[str] = None
    status: Optional[str] = "active"
    join_date: Optional[datetime] = None

    class Config:
        from_attributes = True


# ================= CATEGORY & AUTHOR SCHEMAS =================
class CategoryBase(BaseModel):
    name: str
    description: Optional[str] = None

class CategoryCreate(CategoryBase):
    pass

class Category(CategoryBase):
    id: int

    class Config:
        from_attributes = True

class AuthorBase(BaseModel):
    name: str
    email: Optional[str] = None
    bio: Optional[str] = None

class AuthorCreate(AuthorBase):
    pass

class Author(AuthorBase):
    id: int

    class Config:
        from_attributes = True


# ================= BOOK & COPY SCHEMAS =================
class BookBase(BaseModel):
    title: str
    year: int
    isbn: Optional[str] = None
    publisher: Optional[str] = None
    edition: Optional[str] = None
    description: Optional[str] = None

class BookCreate(BookBase):
    category_id: int
    author_ids: List[int] = []
    initial_copies: Optional[int] = 1

class BookUpdate(BaseModel):
    title: Optional[str] = None
    year: Optional[int] = None
    isbn: Optional[str] = None
    category_id: Optional[int] = None
    author_ids: Optional[List[int]] = None
    publisher: Optional[str] = None
    edition: Optional[str] = None
    description: Optional[str] = None
    is_active: Optional[bool] = None

class BookCopyBase(BaseModel):
    available: bool = True
    status: Optional[str] = "AVAILABLE"
    barcode: Optional[str] = None
    location: Optional[str] = None

class BookCopyCreate(BookCopyBase):
    book_id: int

class BookCopy(BookCopyBase):
    id: int
    book_id: int

    class Config:
        from_attributes = True

class Book(BookBase):
    id: int
    is_active: Optional[bool] = True
    category: Optional[Category] = None
    authors: List[Author] = []
    available_copies_count: Optional[int] = None
    total_copies_count: Optional[int] = None

    class Config:
        from_attributes = True

class BookDetail(Book):
    copies: List[BookCopy] = []


# ================= CIRCULATION & LOAN SCHEMAS =================
class BorrowRequest(BaseModel):
    book_id: int
    due_days: Optional[int] = 14

class ReturnRequest(BaseModel):
    copy_id: Optional[int] = None
    condition_notes: Optional[str] = None

class BorrowTransaction(BaseModel):
    id: int
    student_id: int
    copy_id: int
    borrow_date: datetime
    due_date: datetime
    return_date: Optional[datetime] = None
    status: Optional[str] = "BORROWED"
    fine: float = 0.0
    book_title: Optional[str] = None
    user_name: Optional[str] = None

    class Config:
        from_attributes = True


# ================= FINE SCHEMAS =================
class FineBase(BaseModel):
    amount: float
    reason: Optional[str] = "Overdue return"

class FineCreate(FineBase):
    user_id: int
    transaction_id: Optional[int] = None

class FinePayRequest(BaseModel):
    payment_method: Optional[str] = "Online / Cash"

class Fine(FineBase):
    id: int
    user_id: int
    transaction_id: Optional[int] = None
    issue_date: datetime
    paid_date: Optional[datetime] = None
    status: str

    class Config:
        from_attributes = True


# ================= RESERVATION SCHEMAS =================
class ReservationCreate(BaseModel):
    book_id: int

class Reservation(BaseModel):
    id: int
    user_id: int
    book_id: int
    reservation_date: datetime
    expiry_date: Optional[datetime] = None
    status: str
    book_title: Optional[str] = None
    user_name: Optional[str] = None

    class Config:
        from_attributes = True


# ================= RESEARCH REPOSITORY SCHEMAS =================
class ResearchDomainBase(BaseModel):
    name: str
    description: Optional[str] = None

class ResearchDomain(ResearchDomainBase):
    id: int

    class Config:
        from_attributes = True

class ResearchTopicBase(BaseModel):
    name: str
    description: Optional[str] = None
    domain_id: Optional[int] = None

class ResearchTopic(ResearchTopicBase):
    id: int

    class Config:
        from_attributes = True

class ResearchPaperBase(BaseModel):
    title: str
    abstract: str
    year: int
    doi: Optional[str] = None
    type: Optional[str] = "Conference Paper"
    access_level: Optional[str] = "PUBLIC"

class ResearchPaper(ResearchPaperBase):
    id: int
    metadata_json: Optional[Any] = None
    document_url: Optional[str] = None
    uploaded_by: Optional[int] = None
    domain_id: Optional[int] = None
    topics: List[ResearchTopic] = []
    keywords: List[str] = []
    extracted_topics: List[str] = []
    nlp_summary: Optional[str] = None
    processing_status: Optional[str] = None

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

class ResearchPaperDetail(ResearchPaper):
    processing: Optional[DocumentProcessing] = None
    similar_papers: List[PaperSimilarityResult] = []


# ================= INTERACTION & INTEREST SCHEMAS =================
class PaperInteractionCreate(BaseModel):
    paper_id: int
    interaction_type: str # VIEW, SAVE, DOWNLOAD, CITE

class PaperInteraction(BaseModel):
    id: int
    user_id: int
    paper_id: int
    interaction_type: str
    timestamp: datetime

    class Config:
        from_attributes = True

class UserInterestBase(BaseModel):
    topic: str
    keywords: Optional[str] = None

class UserInterestCreate(UserInterestBase):
    pass

class UserInterest(UserInterestBase):
    id: int
    user_id: int
    created_at: datetime

    class Config:
        from_attributes = True


# ================= RECOMMENDATIONS & ANALYTICS =================
class RecommendationItem(BaseModel):
    target_type: str # 'BOOK' or 'PAPER'
    item_id: int
    title: str
    description: str
    score: float
    reason: str
    domain: Optional[str] = None
    domain_id: Optional[int] = None
    extra: Optional[dict] = None

class AnalyticsSummary(BaseModel):
    total_books: int
    available_copies: int
    total_papers: int
    active_loans: int
    overdue_loans: int
    pending_reservations: int
    unpaid_fines_total: float
    total_users: int
    popular_categories: List[dict]
    research_trends: List[dict]
    most_viewed_papers: List[dict]


# ================= KNOWLEDGE DOMAIN SCHEMAS (MILESTONE 3) =================
DomainStatus = Literal["ACTIVE", "INACTIVE", "ARCHIVED"]
DomainReviewStatus = Literal["PENDING_REVIEW", "APPROVED", "REJECTED"]
DomainAssignmentSource = Literal["RULE", "TOPIC", "CATEGORY", "AI", "ADMIN"]


class KnowledgeDomainCreate(BaseModel):
    domain_name: str = Field(..., min_length=1, max_length=120)
    description: Optional[str] = None
    status: DomainStatus = "ACTIVE"

    @field_validator("domain_name")
    @classmethod
    def _strip_domain_name(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("domain_name cannot be blank")
        return cleaned


class KnowledgeDomainUpdate(BaseModel):
    domain_name: Optional[str] = Field(None, min_length=1, max_length=120)
    description: Optional[str] = None
    status: Optional[DomainStatus] = None

    @field_validator("domain_name")
    @classmethod
    def _strip_domain_name(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("domain_name cannot be blank")
        return cleaned


class KnowledgeDomainSummary(BaseModel):
    domain_id: int
    domain_name: str
    description: Optional[str] = None
    created_at: datetime
    status: str
    book_count: int = 0
    paper_count: int = 0
    total_resource_count: int = 0
    approved_count: int = 0
    pending_review_count: int = 0
    related_topics: List[str] = []

    class Config:
        from_attributes = True


class BookDomainAssign(BaseModel):
    book_id: int
    relevance_score: float = Field(1.0, ge=0.0, le=1.0, allow_inf_nan=False)
    review_status: DomainReviewStatus = "APPROVED"


class PaperDomainAssign(BaseModel):
    paper_id: int
    relevance_score: float = Field(1.0, ge=0.0, le=1.0, allow_inf_nan=False)
    review_status: DomainReviewStatus = "APPROVED"


class DomainMappingReviewUpdate(BaseModel):
    relevance_score: Optional[float] = Field(None, ge=0.0, le=1.0, allow_inf_nan=False)
    review_status: Optional[DomainReviewStatus] = None


class DomainMappingRecord(BaseModel):
    resource_type: Literal["BOOK", "PAPER"]
    resource_id: int
    title: str
    domain_id: int
    domain_name: str
    relevance_score: float
    assignment_source: str
    review_status: str
    created_at: datetime


class DomainRelatedLink(BaseModel):
    domain_id: int
    domain_name: str
    shared_resource_count: int


class DomainResourceSummary(BaseModel):
    resource_type: Literal["BOOK", "PAPER"]
    resource_id: int
    title: str
    year: Optional[int] = None
    relevance_score: float
    review_status: str
    activity_count: Optional[int] = None
    activity_metric: Optional[str] = None
    reason: Optional[str] = None
    is_personalized: bool = False


class DomainBookItem(BaseModel):
    id: int
    title: str
    year: int
    isbn: Optional[str] = None
    publisher: Optional[str] = None
    edition: Optional[str] = None
    description: Optional[str] = None
    category: Optional[Category] = None
    authors: List[Author] = []
    available_copies_count: int = 0
    total_copies_count: int = 0
    relevance_score: float
    assignment_source: str
    review_status: str
    borrow_count: int = 0


class DomainPaperItem(BaseModel):
    id: int
    title: str
    abstract: str
    year: int
    doi: Optional[str] = None
    type: Optional[str] = "Conference Paper"
    access_level: Optional[str] = "PUBLIC"
    document_url: Optional[str] = None
    metadata_json: Optional[Any] = None
    keywords: List[str] = []
    extracted_topics: List[str] = []
    topics: List[ResearchTopic] = []
    nlp_summary: Optional[str] = None
    processing_status: Optional[str] = None
    relevance_score: float
    assignment_source: str
    review_status: str
    interaction_count: int = 0


class KnowledgeDomainDetail(KnowledgeDomainSummary):
    books: List[DomainBookItem] = []
    papers: List[DomainPaperItem] = []
    popular_resources: List[DomainResourceSummary] = []
    recommended_resources: List[DomainResourceSummary] = []
    related_domains: List[DomainRelatedLink] = []
