package com.mkwang.backend.modules.chatbot.service;

import java.util.List;

/** Retrieval over the internal knowledge base (RAG). */
public interface ChatbotQueryService {

    /**
     * The most relevant knowledge chunks for a question, best first. Empty when nothing is relevant
     * enough — the assistant must then say it does not know instead of guessing.
     */
    List<RetrievedChunk> retrieve(String question);

    /** Drops the in-memory copy of knowledge_chunks (after a reindex). */
    void invalidateCache();
}
