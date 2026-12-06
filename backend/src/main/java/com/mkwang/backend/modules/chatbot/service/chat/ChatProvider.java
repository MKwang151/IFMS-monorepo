package com.mkwang.backend.modules.chatbot.service.chat;

import java.util.List;

/**
 * Generates the assistant's reply given retrieved context, prior turns and the user's question.
 * Implementations are selected by {@code app.chatbot.provider}, same convention as
 * {@code ReceiptExtractor} in the AI module.
 */
public interface ChatProvider {

    /** Value matched against {@code app.chatbot.provider}, e.g. "gemini" or "mock". */
    String provider();

    /** False when required configuration (e.g. API key) is missing. */
    boolean isConfigured();

    /**
     * @param context  retrieved knowledge chunks, concatenated with headings, or empty if nothing
     *                 relevant was found
     * @param history  prior turns in this conversation (may be empty), oldest first
     * @param question the user's current message
     */
    String reply(String context, List<ChatTurn> history, String question);
}
