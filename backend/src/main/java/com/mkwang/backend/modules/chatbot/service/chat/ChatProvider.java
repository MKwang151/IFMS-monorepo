package com.mkwang.backend.modules.chatbot.service.chat;

/**
 * One step of the assistant engine: given the conversation so far (including earlier tool calls and
 * their results), the offered tools and the retrieved documents, return either a final text answer
 * or a list of tool calls. The engine never executes anything itself — the orchestrator runs the
 * (read-only) tools and loops. Implementations are selected by {@code app.chatbot.provider}.
 */
public interface ChatProvider {

    /** Value matched against {@code app.chatbot.provider}. */
    String provider();

    /** False when required configuration (e.g. API key) is missing. */
    boolean isConfigured();

    ModelReply generate(ModelRequest request);
}
