import json
from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from sqlalchemy.orm import Session
from app.config import get_settings
from app.core.security import create_access_token, get_current_user, hash_password, verify_password
from app.database import get_db
from app.models import (
    Conversation,
    Document,
    DocumentChunk,
    Flashcard,
    Message,
    QuizResult,
    User,
    WeakTopic,
)
from app.schemas import (
    ChatRequest,
    FlashcardGenerateRequest,
    FlashcardStatusRequest,
    LoginRequest,
    QuizGenerateRequest,
    QuizSubmitRequest,
    RegisterRequest,
)
from app.services.embedding_service import get_embedding_service
from app.services.faiss_service import get_faiss_manager
from app.services.llm_service import NOT_FOUND_RESPONSE, LLMService
from app.services.pdf_service import chunk_pages, extract_pdf_pages

router = APIRouter()


@router.get("/health")
def health():
    return {"status": "ok", "backend": "fastapi"}


@router.post("/auth/register", status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, db: Session = Depends(get_db)):
    email = payload.email.strip().lower()
    if db.query(User).filter(User.email == email).first():
        raise HTTPException(status_code=409, detail="Email already registered")
    user = User(name=payload.name.strip(), email=email, password_hash=hash_password(payload.password))
    db.add(user)
    db.commit()
    db.refresh(user)
    token = create_access_token(user)
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": {"id": user.id, "name": user.name, "email": user.email, "created_at": user.created_at},
    }


@router.post("/auth/login")
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == payload.email.strip().lower()).first()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    token = create_access_token(user)
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": {"id": user.id, "name": user.name, "email": user.email, "created_at": user.created_at},
    }


@router.get("/auth/me")
def me(current_user: User = Depends(get_current_user)):
    return {
        "user": {
            "id": current_user.id,
            "name": current_user.name,
            "email": current_user.email,
            "created_at": current_user.created_at,
        }
    }


@router.post("/documents/upload", status_code=status.HTTP_201_CREATED)
async def upload_documents(
    files: list[UploadFile] = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    settings = get_settings()
    embedder = get_embedding_service()
    faiss_mgr = get_faiss_manager()
    uploaded = []
    errors = []

    for f in files:
        fname = f.filename or "workshop_notes.pdf"
        if not fname.lower().endswith(".pdf"):
            errors.append({"filename": fname, "error": "Only PDF files (.pdf) are supported"})
            continue
        raw = await f.read()
        if len(raw) > settings.max_pdf_bytes:
            errors.append({"filename": fname, "error": "PDF exceeds 20 MB size limit"})
            continue

        doc = Document(
            user_id=current_user.id,
            filename=fname,
            file_size=len(raw),
            processing_status="processing",
        )
        db.add(doc)
        db.commit()
        db.refresh(doc)

        try:
            pages = extract_pdf_pages(raw)
            chunks = chunk_pages(pages, target_tokens=500, overlap_tokens=80)
            chunk_models = []
            for ch in chunks:
                cm = DocumentChunk(
                    document_id=doc.id,
                    user_id=current_user.id,
                    chunk_index=ch.chunk_index,
                    chunk_text=ch.chunk_text,
                    page_number=ch.page_number,
                    token_count=ch.token_count,
                )
                db.add(cm)
                chunk_models.append(cm)
            db.flush()

            vectors = embedder.embed_texts([c.chunk_text for c in chunk_models])
            faiss_mgr.add_chunks(current_user.id, doc.id, chunk_models, vectors)

            doc.page_count = len(pages)
            doc.processing_status = "ready"
            db.commit()
            db.refresh(doc)
            uploaded.append(doc)
        except Exception as exc:
            doc.processing_status = "failed"
            doc.error_message = str(exc)
            db.commit()
            errors.append({"filename": fname, "error": str(exc)})

    if not uploaded and errors:
        raise HTTPException(status_code=400, detail=errors[0]["error"])

    return {"documents": uploaded, "errors": errors}


@router.get("/documents")
def list_documents(
    q: str = Query(default=""),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=50, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(Document).filter(Document.user_id == current_user.id)
    if q.strip():
        query = query.filter(Document.filename.ilike(f"%{q.strip()}%"))
    total = query.count()
    docs = query.order_by(Document.id.desc()).offset((page - 1) * limit).limit(limit).all()
    return {"documents": docs, "total": total, "page": page, "limit": limit}


@router.delete("/documents/{doc_id}")
def delete_document(
    doc_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    doc = db.query(Document).filter(Document.id == doc_id, Document.user_id == current_user.id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    db.delete(doc)
    db.commit()
    get_faiss_manager().rebuild_user_index(current_user.id, db, get_embedding_service())
    return {"deleted": True, "id": doc_id}


@router.post("/chat")
def chat(
    payload: ChatRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    doc_scope = None
    if payload.mode == "document":
        if not payload.document_id:
            raise HTTPException(status_code=400, detail="document_id required for document mode")
        doc = (
            db.query(Document)
            .filter(Document.id == payload.document_id, Document.user_id == current_user.id)
            .first()
        )
        if not doc:
            raise HTTPException(status_code=404, detail="Selected document not found")
        doc_scope = doc.id

    if payload.conversation_id:
        conv = (
            db.query(Conversation)
            .filter(Conversation.id == payload.conversation_id, Conversation.user_id == current_user.id)
            .first()
        )
        if not conv:
            raise HTTPException(status_code=404, detail="Conversation not found")
    else:
        title = payload.message[:57] + "..." if len(payload.message) > 60 else payload.message
        conv = Conversation(user_id=current_user.id, document_id=doc_scope, title=title)
        db.add(conv)
        db.commit()
        db.refresh(conv)

    recent_msgs = (
        db.query(Message)
        .filter(Message.conversation_id == conv.id)
        .order_by(Message.id.desc())
        .limit(6)
        .all()
    )
    recent_history = [{"role": m.role, "content": m.content} for m in reversed(recent_msgs)]

    q_vec = get_embedding_service().embed_query(payload.message)
    matches = get_faiss_manager().search(
        current_user.id, q_vec, db, document_id=doc_scope, top_k=5
    )

    if recent_history and len(matches) < 2:
        from app.models.entities import DocumentChunk
        prior_refs: list[tuple[int, int]] = []
        for m in reversed(recent_msgs):
            if m.role == "assistant" and m.sources_json:
                try:
                    for src in json.loads(m.sources_json):
                        did = src.get("documentId")
                        pg = src.get("pageNumber")
                        if isinstance(did, int) and isinstance(pg, int) and (doc_scope is None or did == doc_scope):
                            prior_refs.append((did, pg))
                except Exception:
                    pass
                if prior_refs:
                    break
        seen_ids = {m.get("chunk_id") for m in matches if m.get("chunk_id") is not None}
        for did, pg in prior_refs:
            rows = (
                db.query(DocumentChunk, Document.filename)
                .join(Document, Document.id == DocumentChunk.document_id)
                .filter(
                    DocumentChunk.user_id == current_user.id,
                    DocumentChunk.document_id == did,
                    DocumentChunk.page_number == pg,
                )
                .order_by(DocumentChunk.chunk_index.asc())
                .all()
            )
            for chunk, fname in rows:
                if chunk.id not in seen_ids:
                    seen_ids.add(chunk.id)
                    matches.append(
                        {
                            "chunk_id": chunk.id,
                            "document_id": chunk.document_id,
                            "filename": fname,
                            "page_number": chunk.page_number,
                            "chunk_text": chunk.chunk_text,
                            "score": 0.5,
                        }
                    )
                    if len(matches) >= 5:
                        break
            if len(matches) >= 5:
                break

    llm = LLMService()
    answer = llm.answer_question(payload.message, matches, recent_history) if matches else NOT_FOUND_RESPONSE
    sources = (
        [
            {
                "documentId": m["document_id"],
                "filename": m["filename"],
                "pageNumber": m["page_number"],
                "excerpt": m["chunk_text"][:260],
                "score": m["score"],
            }
            for m in matches
        ]
        if NOT_FOUND_RESPONSE not in answer
        else []
    )

    user_msg = Message(conversation_id=conv.id, role="user", content=payload.message)
    bot_msg = Message(
        conversation_id=conv.id, role="assistant", content=answer, sources_json=json.dumps(sources)
    )
    db.add_all([user_msg, bot_msg])
    db.commit()
    return {"conversation": conv, "userMessage": user_msg, "assistantMessage": bot_msg, "sources": sources}


@router.get("/conversations")
def list_conversations(
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=30, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    q = db.query(Conversation).filter(Conversation.user_id == current_user.id)
    total = q.count()
    items = q.order_by(Conversation.updated_at.desc()).offset((page - 1) * limit).limit(limit).all()
    return {"conversations": items, "total": total, "page": page, "limit": limit}


@router.get("/conversations/{conv_id}")
def get_conversation(
    conv_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    conv = (
        db.query(Conversation)
        .filter(Conversation.id == conv_id, Conversation.user_id == current_user.id)
        .first()
    )
    if not conv:
        raise HTTPException(status_code=404, detail="Conversation not found")
    msgs = db.query(Message).filter(Message.conversation_id == conv.id).order_by(Message.id.asc()).all()
    return {"conversation": conv, "messages": msgs}


@router.delete("/conversations/{conv_id}")
def delete_conversation(
    conv_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    conv = (
        db.query(Conversation)
        .filter(Conversation.id == conv_id, Conversation.user_id == current_user.id)
        .first()
    )
    if not conv:
        raise HTTPException(status_code=404, detail="Conversation not found")
    db.delete(conv)
    db.commit()
    return {"deleted": True, "id": conv_id}


@router.post("/flashcards/generate", status_code=status.HTTP_201_CREATED)
def generate_flashcards(
    payload: FlashcardGenerateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    q = (
        db.query(DocumentChunk, Document.filename)
        .join(Document, Document.id == DocumentChunk.document_id)
        .filter(DocumentChunk.user_id == current_user.id, Document.processing_status == "ready")
    )
    if payload.document_id:
        q = q.filter(DocumentChunk.document_id == payload.document_id)
    rows = q.limit(8).all()
    if not rows:
        raise HTTPException(status_code=400, detail="No processed documents available")
    chunks = [
        {"filename": fn, "page_number": c.page_number, "chunk_text": c.chunk_text}
        for c, fn in rows
    ]
    cards = LLMService().generate_flashcards_json(chunks, payload.count)
    created = []
    for c in cards:
        fc = Flashcard(
            user_id=current_user.id,
            document_id=payload.document_id,
            topic=c.get("topic", "Workshop Notes"),
            question=c["question"],
            answer=c["answer"],
        )
        db.add(fc)
        created.append(fc)
    db.commit()
    return {"flashcards": created}


@router.get("/flashcards")
def list_flashcards(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    cards = db.query(Flashcard).filter(Flashcard.user_id == current_user.id).order_by(Flashcard.id.desc()).all()
    return {"flashcards": cards}


@router.patch("/flashcards/{card_id}")
def update_flashcard(
    card_id: int,
    payload: FlashcardStatusRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    card = db.query(Flashcard).filter(Flashcard.id == card_id, Flashcard.user_id == current_user.id).first()
    if not card:
        raise HTTPException(status_code=404, detail="Flashcard not found")
    card.status = payload.status
    db.commit()
    db.refresh(card)
    return {"flashcard": card}


@router.delete("/flashcards/{card_id}")
def delete_flashcard(
    card_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    card = db.query(Flashcard).filter(Flashcard.id == card_id, Flashcard.user_id == current_user.id).first()
    if not card:
        raise HTTPException(status_code=404, detail="Flashcard not found")
    db.delete(card)
    db.commit()
    return {"deleted": True, "id": card_id}


@router.post("/quiz/generate")
def generate_quiz(
    payload: QuizGenerateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    q = (
        db.query(DocumentChunk, Document.filename)
        .join(Document, Document.id == DocumentChunk.document_id)
        .filter(DocumentChunk.user_id == current_user.id, Document.processing_status == "ready")
    )
    if payload.document_id:
        q = q.filter(DocumentChunk.document_id == payload.document_id)
    rows = q.limit(10).all()
    if not rows:
        raise HTTPException(status_code=400, detail="No processed documents available")
    chunks = [
        {"filename": fn, "page_number": c.page_number, "chunk_text": c.chunk_text}
        for c, fn in rows
    ]
    return {"questions": LLMService().generate_quiz_json(chunks, payload.count, payload.topic)}


@router.post("/quiz/submit", status_code=status.HTTP_201_CREATED)
def submit_quiz(
    payload: QuizSubmitRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    score = sum(1 for i in payload.items if i.selectedIndex == i.correctIndex)
    topics: dict[str, list[int]] = {}
    for item in payload.items:
        arr = topics.setdefault(item.topic, [0, 0])
        arr[1] += 1
        if item.selectedIndex == item.correctIndex:
            arr[0] += 1

    primary_topic = " & ".join(list(topics.keys())[:2])
    qr = QuizResult(
        user_id=current_user.id,
        document_id=payload.document_id,
        topic=primary_topic,
        score=score,
        total_questions=len(payload.items),
        details_json=json.dumps([i.model_dump() for i in payload.items]),
    )
    db.add(qr)

    for topic, (correct, total) in topics.items():
        wt = (
            db.query(WeakTopic)
            .filter(WeakTopic.user_id == current_user.id, WeakTopic.topic == topic)
            .first()
        )
        if not wt:
            wt = WeakTopic(
                user_id=current_user.id,
                topic=topic,
                correct_count=correct,
                total_attempts=total,
                accuracy=round((correct / total) * 100, 1),
                attempt_count=1,
            )
            db.add(wt)
        else:
            wt.correct_count += correct
            wt.total_attempts += total
            wt.accuracy = round((wt.correct_count / wt.total_attempts) * 100, 1)
            wt.attempt_count += 1

    db.commit()
    db.refresh(qr)
    return {"quizResult": qr}


@router.get("/quiz/history")
def quiz_history(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    items = (
        db.query(QuizResult)
        .filter(QuizResult.user_id == current_user.id)
        .order_by(QuizResult.id.desc())
        .all()
    )
    return {"history": items}


@router.get("/analytics/weak-topics")
def analytics_weak_topics(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    all_topics = (
        db.query(WeakTopic)
        .filter(WeakTopic.user_id == current_user.id)
        .order_by(WeakTopic.accuracy.asc())
        .all()
    )
    weak = [t for t in all_topics if t.accuracy < 75]
    strong = [t for t in all_topics if t.accuracy >= 75]
    return {"all_topics": all_topics, "weak_topics": weak, "strong_topics": strong}


@router.get("/analytics/progress")
def analytics_progress(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    docs_count = (
        db.query(Document)
        .filter(Document.user_id == current_user.id, Document.processing_status == "ready")
        .count()
    )
    fc_count = db.query(Flashcard).filter(Flashcard.user_id == current_user.id).count()
    quizzes = db.query(QuizResult).filter(QuizResult.user_id == current_user.id).all()
    return {
        "totals": {
            "documents": docs_count,
            "flashcards": fc_count,
            "quizzes_taken": len(quizzes),
        }
    }
