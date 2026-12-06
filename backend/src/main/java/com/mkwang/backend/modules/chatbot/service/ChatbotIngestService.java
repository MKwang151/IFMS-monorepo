package com.mkwang.backend.modules.chatbot.service;

public interface ChatbotIngestService {

    /**
     * Re-reads every knowledge document from classpath:chatbot-knowledge/*.md, re-chunks and
     * re-embeds them, and replaces the knowledge_chunks table with the result.
     *
     * @return number of chunks ingested
     */
    int reindex();

    /**
     * Same as {@link #reindex()} but with no permission check — called only by DataInitializer at
     * startup, which runs with no authenticated principal. Never expose this via a controller.
     */
    int reindexForStartup();

    /**
     * True when knowledge_chunks holds exactly the current documents' chunks, embedded by the
     * currently configured provider — otherwise startup re-indexes (documents edited, or the
     * embedding provider changed, which makes old vectors incomparable).
     */
    boolean isUpToDate();
}
