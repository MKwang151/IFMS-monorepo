package com.mkwang.backend.modules.chatbot.service.embedding;

import java.util.ArrayList;
import java.util.List;

/**
 * Turns text into an embedding vector. Implementations are selected by
 * {@code app.chatbot.provider}, the same way {@code ReceiptExtractor} is in the AI module.
 */
public interface EmbeddingProvider {

    /** Value matched against {@code app.chatbot.provider}, e.g. "gemini" or "mock". */
    String provider();

    /** False when required configuration (e.g. API key) is missing. */
    boolean isConfigured();

    float[] embed(String text);

    /** Batch embedding for ingestion — override to use a real batch API call where available. */
    default List<float[]> embedBatch(List<String> texts) {
        List<float[]> result = new ArrayList<>(texts.size());
        for (String text : texts) {
            result.add(embed(text));
        }
        return result;
    }
}
