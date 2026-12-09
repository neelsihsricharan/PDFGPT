import json
import os
from dataclasses import dataclass
import faiss
import numpy as np
from sqlalchemy.orm import Session
from app.config import get_settings
from app.models import Document, DocumentChunk
from app.services.embedding_service import EmbeddingService


@dataclass
class VectorMeta:
    vector_id: int
    chunk_id: int
    document_id: int
    user_id: int
    page_number: int


class UserFaissManager:
    def __init__(self, faiss_dir: str, dim: int = 384):
        self.faiss_dir = faiss_dir
        self.dim = dim
        os.makedirs(faiss_dir, exist_ok=True)

    def _index_path(self, user_id: int) -> str:
        return os.path.join(self.faiss_dir, f"user_{user_id}.index")

    def _meta_path(self, user_id: int) -> str:
        return os.path.join(self.faiss_dir, f"user_{user_id}.meta.json")

    def _load(self, user_id: int) -> tuple[faiss.Index, list[VectorMeta]]:
        idx_path = self._index_path(user_id)
        meta_path = self._meta_path(user_id)
        if os.path.exists(idx_path) and os.path.exists(meta_path):
            index = faiss.read_index(idx_path)
            with open(meta_path, "r", encoding="utf-8") as f:
                raw = json.load(f)
            metas = [VectorMeta(**m) for m in raw]
            return index, metas
        return faiss.IndexFlatIP(self.dim), []

    def _save(self, user_id: int, index: faiss.Index, metas: list[VectorMeta]) -> None:
        faiss.write_index(index, self._index_path(user_id))
        with open(self._meta_path(user_id), "w", encoding="utf-8") as f:
            json.dump([m.__dict__ for m in metas], f)

    def add_chunks(
        self,
        user_id: int,
        document_id: int,
        chunks: list[DocumentChunk],
        embeddings: np.ndarray,
    ) -> None:
        index, metas = self._load(user_id)
        start_id = len(metas)
        index.add(embeddings)
        for offset, chunk in enumerate(chunks):
            metas.append(
                VectorMeta(
                    vector_id=start_id + offset,
                    chunk_id=chunk.id,
                    document_id=document_id,
                    user_id=user_id,
                    page_number=chunk.page_number,
                )
            )
        self._save(user_id, index, metas)

    def rebuild_user_index(
        self,
        user_id: int,
        db: Session,
        embedder: EmbeddingService,
    ) -> int:
        chunks = (
            db.query(DocumentChunk)
            .join(Document, Document.id == DocumentChunk.document_id)
            .filter(DocumentChunk.user_id == user_id, Document.processing_status == "ready")
            .order_by(DocumentChunk.id.asc())
            .all()
        )
        index = faiss.IndexFlatIP(self.dim)
        metas: list[VectorMeta] = []
        if chunks:
            vectors = embedder.embed_texts([c.chunk_text for c in chunks])
            index.add(vectors)
            for i, c in enumerate(chunks):
                metas.append(
                    VectorMeta(
                        vector_id=i,
                        chunk_id=c.id,
                        document_id=c.document_id,
                        user_id=user_id,
                        page_number=c.page_number,
                    )
                )
        self._save(user_id, index, metas)
        return len(metas)

    def search(
        self,
        user_id: int,
        query_vector: np.ndarray,
        db: Session,
        document_id: int | None = None,
        top_k: int = 5,
        min_score: float = 0.15,
    ) -> list[dict]:
        index, metas = self._load(user_id)
        if index.ntotal == 0 or not metas:
            return []

        q = np.expand_dims(query_vector.astype(np.float32), axis=0)
        k = min(index.ntotal, max(top_k * 4, 20))
        scores, indices = index.search(q, k)

        chunk_ids: list[int] = []
        score_by_chunk: dict[int, float] = {}
        for score, vec_idx in zip(scores[0], indices[0]):
            if vec_idx < 0 or vec_idx >= len(metas):
                continue
            meta = metas[vec_idx]
            if document_id is not None and meta.document_id != document_id:
                continue
            if float(score) < min_score:
                continue
            chunk_ids.append(meta.chunk_id)
            score_by_chunk[meta.chunk_id] = float(score)
            if len(chunk_ids) >= top_k:
                break

        if not chunk_ids:
            return []

        rows = (
            db.query(DocumentChunk, Document.filename)
            .join(Document, Document.id == DocumentChunk.document_id)
            .filter(DocumentChunk.id.in_(chunk_ids), DocumentChunk.user_id == user_id)
            .all()
        )
        row_map = {chunk.id: (chunk, filename) for chunk, filename in rows}
        results = []
        for cid in chunk_ids:
            if cid in row_map:
                chunk, filename = row_map[cid]
                results.append(
                    {
                        "chunk_id": chunk.id,
                        "document_id": chunk.document_id,
                        "filename": filename,
                        "page_number": chunk.page_number,
                        "chunk_text": chunk.chunk_text,
                        "score": round(score_by_chunk[cid], 4),
                    }
                )
        return results


def get_faiss_manager() -> UserFaissManager:
    return UserFaissManager(get_settings().faiss_dir)
