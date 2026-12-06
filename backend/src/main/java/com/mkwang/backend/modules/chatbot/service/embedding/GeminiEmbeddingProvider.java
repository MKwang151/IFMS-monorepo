package com.mkwang.backend.modules.chatbot.service.embedding;

import com.fasterxml.jackson.databind.JsonNode;
import com.mkwang.backend.common.exception.AiUnavailableException;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;

import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * Embeds text with the Gemini API's embedContent / batchEmbedContents endpoints.
 * Uses the same API key / base-url as {@code GeminiReceiptExtractor} (app.ai.gemini.*).
 */
@Slf4j
@Component
public class GeminiEmbeddingProvider implements EmbeddingProvider {

    private static final int BATCH_SIZE = 20;

    private final RestClient restClient;
    private final String apiKey;
    private final String model;

    public GeminiEmbeddingProvider(
            RestClient.Builder restClientBuilder,
            @Value("${app.ai.gemini.base-url}") String baseUrl,
            @Value("${app.ai.gemini.api-key:}") String apiKey,
            @Value("${app.chatbot.embedding-model}") String model,
            @Value("${app.ai.timeout-ms}") long timeoutMs) {
        this.apiKey = apiKey;
        this.model = model;

        SimpleClientHttpRequestFactory requestFactory = new SimpleClientHttpRequestFactory();
        requestFactory.setConnectTimeout(Duration.ofMillis(Math.min(timeoutMs, 10_000)));
        requestFactory.setReadTimeout(Duration.ofMillis(timeoutMs));

        this.restClient = restClientBuilder
                .baseUrl(baseUrl)
                .requestFactory(requestFactory)
                .defaultHeader(HttpHeaders.CONTENT_TYPE, MediaType.APPLICATION_JSON_VALUE)
                .build();
    }

    @Override
    public String provider() {
        return "gemini";
    }

    @Override
    public boolean isConfigured() {
        return apiKey != null && !apiKey.isBlank();
    }

    @Override
    public float[] embed(String text) {
        if (!isConfigured()) {
            throw new AiUnavailableException("Trợ lý ảo chưa sẵn sàng, vui lòng thử lại sau");
        }
        Map<String, Object> body = Map.of(
                "model", "models/" + model,
                "content", Map.of("parts", List.of(Map.of("text", text))));
        try {
            JsonNode response = restClient.post()
                    .uri("/models/{model}:embedContent", model)
                    .header("x-goog-api-key", apiKey)
                    .body(body)
                    .retrieve()
                    .body(JsonNode.class);
            return values(response == null ? null : response.path("embedding"));
        } catch (RestClientResponseException | ResourceAccessException e) {
            log.warn("[Chatbot][Gemini] embed() failed: {}", e.getMessage());
            throw new AiUnavailableException("Trợ lý ảo đang quá tải, vui lòng thử lại sau");
        }
    }

    @Override
    public List<float[]> embedBatch(List<String> texts) {
        if (!isConfigured()) {
            throw new AiUnavailableException("Trợ lý ảo chưa sẵn sàng, vui lòng thử lại sau");
        }
        List<float[]> result = new ArrayList<>(texts.size());
        for (int start = 0; start < texts.size(); start += BATCH_SIZE) {
            List<String> slice = texts.subList(start, Math.min(start + BATCH_SIZE, texts.size()));
            List<Map<String, Object>> requests = slice.stream()
                    .map(text -> Map.<String, Object>of(
                            "model", "models/" + model,
                            "content", Map.of("parts", List.of(Map.of("text", text)))))
                    .toList();
            try {
                JsonNode response = restClient.post()
                        .uri("/models/{model}:batchEmbedContents", model)
                        .header("x-goog-api-key", apiKey)
                        .body(Map.of("requests", requests))
                        .retrieve()
                        .body(JsonNode.class);
                JsonNode embeddings = response == null ? null : response.path("embeddings");
                if (embeddings == null || !embeddings.isArray() || embeddings.size() != slice.size()) {
                    throw new AiUnavailableException("Trợ lý ảo không trả về đủ dữ liệu, vui lòng thử lại sau");
                }
                for (JsonNode embedding : embeddings) {
                    result.add(values(embedding));
                }
            } catch (RestClientResponseException | ResourceAccessException e) {
                log.warn("[Chatbot][Gemini] embedBatch() failed: {}", e.getMessage());
                throw new AiUnavailableException("Trợ lý ảo đang quá tải, vui lòng thử lại sau");
            }
        }
        return result;
    }

    private float[] values(JsonNode embeddingNode) {
        JsonNode valuesNode = embeddingNode == null ? null : embeddingNode.path("values");
        if (valuesNode == null || !valuesNode.isArray() || valuesNode.isEmpty()) {
            throw new AiUnavailableException("Trợ lý ảo không trả về kết quả, vui lòng thử lại sau");
        }
        float[] result = new float[valuesNode.size()];
        for (int i = 0; i < result.length; i++) {
            result[i] = (float) valuesNode.get(i).asDouble();
        }
        return result;
    }
}
