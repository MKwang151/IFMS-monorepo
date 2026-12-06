package com.mkwang.backend.modules.chatbot.service.embedding;

import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.util.Locale;

/**
 * Offline stand-in for {@code app.chatbot.provider=mock}. Produces a deterministic bag-of-words
 * style vector (hashed word positions) so retrieval still behaves sensibly — texts that share
 * words score closer together — without any network call or API key.
 */
@Component
public class MockEmbeddingProvider implements EmbeddingProvider {

    private static final int DIMENSIONS = 256;

    @Override
    public String provider() {
        return "mock";
    }

    @Override
    public boolean isConfigured() {
        return true;
    }

    @Override
    public float[] embed(String text) {
        float[] vector = new float[DIMENSIONS];
        if (text == null || text.isBlank()) {
            return vector;
        }
        String normalized = text.toLowerCase(Locale.ROOT).replaceAll("[^\\p{L}\\p{N}\\s]", " ");
        for (String word : normalized.split("\\s+")) {
            if (word.isBlank()) {
                continue;
            }
            int bucket = Math.floorMod(hash(word), DIMENSIONS);
            vector[bucket] += 1f;
        }
        normalize(vector);
        return vector;
    }

    private static int hash(String word) {
        int h = 0;
        for (byte b : word.getBytes(StandardCharsets.UTF_8)) {
            h = h * 31 + b;
        }
        return h;
    }

    private static void normalize(float[] vector) {
        double sumSquares = 0;
        for (float v : vector) {
            sumSquares += (double) v * v;
        }
        if (sumSquares == 0) {
            return;
        }
        float norm = (float) Math.sqrt(sumSquares);
        for (int i = 0; i < vector.length; i++) {
            vector[i] /= norm;
        }
    }
}
