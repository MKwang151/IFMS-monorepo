-- Knowledge base for the RAG chatbot (Phase A: static-document Q&A, no live financial data).
-- Each row is one chunk of a self-authored knowledge document plus its embedding vector,
-- stored as a JSON array of floats (no pgvector extension available on the current postgres:16-alpine
-- image — cosine similarity is computed in the application layer at query time instead, which is
-- fast enough for the corpus size this project uses).
CREATE TABLE IF NOT EXISTS knowledge_chunks (
    id BIGSERIAL PRIMARY KEY,
    created_at TIMESTAMP NOT NULL,
    updated_at TIMESTAMP NOT NULL,
    created_by BIGINT,
    updated_by BIGINT,
    source_doc VARCHAR(200) NOT NULL,
    heading VARCHAR(300),
    chunk_index INT NOT NULL,
    content TEXT NOT NULL,
    token_count INT NOT NULL,
    embedding JSONB NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_source_doc ON knowledge_chunks(source_doc);
