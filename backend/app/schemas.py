from pydantic import BaseModel, EmailStr, Field


class RegisterRequest(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(min_length=6, max_length=128)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1)


class ChatRequest(BaseModel):
    message: str = Field(min_length=1)
    mode: str = Field(default="all", pattern="^(all|document)$")
    document_id: int | None = None
    conversation_id: int | None = None


class FlashcardGenerateRequest(BaseModel):
    document_id: int | None = None
    count: int = Field(default=6, ge=2, le=12)


class FlashcardStatusRequest(BaseModel):
    status: str = Field(pattern="^(unreviewed|known|needs_revision)$")


class QuizGenerateRequest(BaseModel):
    document_id: int | None = None
    count: int = Field(default=5, ge=2, le=10)
    topic: str | None = None


class QuizSubmissionItem(BaseModel):
    topic: str
    question: str
    options: list[str] = Field(min_length=4, max_length=4)
    correctIndex: int = Field(ge=0, le=3)
    selectedIndex: int = Field(ge=0, le=3)
    explanation: str | None = None
    sourceRef: str | None = None


class QuizSubmitRequest(BaseModel):
    document_id: int | None = None
    items: list[QuizSubmissionItem] = Field(min_length=1)
