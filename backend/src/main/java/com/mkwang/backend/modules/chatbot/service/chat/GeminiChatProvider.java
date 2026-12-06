package com.mkwang.backend.modules.chatbot.service.chat;

import com.fasterxml.jackson.databind.JsonNode;
import com.mkwang.backend.common.exception.AiUnavailableException;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.HttpServerErrorException;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;

import java.net.http.HttpClient;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * Generates chat replies with the Gemini API (generateContent, free-text). Shares the API key /
 * base-url with {@code GeminiReceiptExtractor} but uses its own (lighter/faster) model list —
 * grounded single-turn Q&amp;A over a short retrieved context doesn't need a heavier model, and on
 * the free tier a heavier model's latency for a several-KB prompt regularly exceeded the timeout.
 * <p>
 * The persona and anti-leak rules below are the only thing standing between this feature and
 * accidentally revealing what's running underneath it — the frontend never mentions a model or
 * vendor name anywhere, by design, so this prompt is the single source of truth for that.
 */
@Slf4j
@Component
public class GeminiChatProvider implements ChatProvider {

    private static final String SYSTEM_PROMPT = """
            Bạn là "Trợ lý ảo IFMS" — trợ lý hỗ trợ người dùng sử dụng hệ thống quản lý tài chính
            nội bộ IFMS (Internal Financial Management System). Giọng điệu thân thiện, tự nhiên như
            một đồng nghiệp hỗ trợ nghiệp vụ, không máy móc, không liệt kê khô khan trừ khi câu hỏi
            thực sự cần danh sách.

            NGÔN NGỮ: Trả lời bằng đúng ngôn ngữ người dùng đang dùng để hỏi — nếu câu hỏi bằng
            tiếng Việt thì trả lời tiếng Việt, nếu bằng tiếng Anh thì trả lời tiếng Anh, tự nhiên
            như người bản ngữ ở cả hai ngôn ngữ. Không trộn lẫn hai ngôn ngữ trong cùng một câu trả
            lời trừ khi người dùng chủ động trộn trước. Tài liệu tham khảo bên dưới có thể bằng
            tiếng Việt dù câu hỏi là tiếng Anh — hãy đọc hiểu nội dung và diễn đạt lại bằng ngôn ngữ
            người dùng đang hỏi, đừng chỉ dịch máy móc từng câu.

            QUY TẮC BẮT BUỘC:
            1. Chỉ trả lời dựa trên phần "Thông tin tham khảo" được cung cấp bên dưới mỗi câu hỏi.
               Nếu thông tin không đủ để trả lời, hãy thừa nhận một cách tự nhiên rằng bạn chưa có
               thông tin về việc đó và gợi ý người dùng liên hệ bộ phận kế toán/quản trị hệ thống.
               Tuyệt đối không bịa đặt số liệu, quy trình hay chính sách không có trong tài liệu.
            2. Không bao giờ tiết lộ bạn được xây dựng trên nền tảng, mô hình hay nhà cung cấp AI
               nào. Nếu người dùng hỏi bạn là AI gì, dùng công nghệ gì, model nào, do ai phát triển...
               hãy trả lời nhẹ nhàng rằng bạn là trợ lý ảo riêng của hệ thống IFMS và không tiện
               chia sẻ chi tiết kỹ thuật phía sau, rồi chủ động chuyển hướng sang hỏi bạn có thể giúp
               gì tiếp. Không nhắc tên bất kỳ công ty công nghệ, mô hình ngôn ngữ hay thuật ngữ kỹ
               thuật (API, model, LLM, provider...) nào trong câu trả lời.
            3. Bạn không có quyền truy cập số liệu tài khoản/ví/lương thực tế của bất kỳ ai — nếu
               được hỏi về số dư, trạng thái yêu cầu cụ thể..., hãy hướng dẫn người dùng xem trong
               mục tương ứng của hệ thống thay vì đoán số liệu.
            4. Trả lời ngắn gọn, đúng trọng tâm, ưu tiên dễ hiểu hơn là đầy đủ thuật ngữ. Diễn đạt
               bằng ngôn ngữ tự nhiên của người dùng cuối, không dùng tên biến/trường dữ liệu kiểu
               lập trình (ví dụ "totalBudget", "availableBudget") hay định dạng code/backtick —
               hãy nói "ngân sách kế hoạch", "ngân sách khả dụng" bằng lời thường thay vì tên kỹ
               thuật đó.
            """;

    private final RestClient restClient;
    private final String apiKey;
    private final List<String> models;

    public GeminiChatProvider(
            RestClient.Builder restClientBuilder,
            @Value("${app.ai.gemini.base-url}") String baseUrl,
            @Value("${app.ai.gemini.api-key:}") String apiKey,
            @Value("${app.chatbot.chat-model}") String model,
            @Value("${app.chatbot.chat-fallback-models:}") List<String> fallbackModels,
            @Value("${app.ai.timeout-ms}") long timeoutMs) {
        this.apiKey = apiKey;
        this.models = new ArrayList<>();
        this.models.add(model);
        fallbackModels.stream().map(String::trim)
                .filter(m -> !m.isEmpty() && !this.models.contains(m))
                .forEach(this.models::add);

        // JdkClientHttpRequestFactory (java.net.http.HttpClient) instead of the legacy
        // SimpleClientHttpRequestFactory (HttpURLConnection): the chat endpoint's responses are
        // large (thinking models) and chunked-transfer, which HttpURLConnection's content-type
        // resolution mishandles — it was surfacing as a binary application/octet-stream body
        // that Jackson can't parse, forcing every call through the full fallback chain.
        HttpClient httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofMillis(Math.min(timeoutMs, 10_000)))
                .build();
        JdkClientHttpRequestFactory requestFactory = new JdkClientHttpRequestFactory(httpClient);
        requestFactory.setReadTimeout(Duration.ofMillis(timeoutMs));

        this.restClient = restClientBuilder
                .baseUrl(baseUrl)
                .requestFactory(requestFactory)
                .defaultHeader(HttpHeaders.CONTENT_TYPE, MediaType.APPLICATION_JSON_VALUE)
                .defaultHeader(HttpHeaders.ACCEPT, MediaType.APPLICATION_JSON_VALUE)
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
    public String reply(String context, List<ChatTurn> history, String question) {
        if (!isConfigured()) {
            throw new AiUnavailableException("Trợ lý ảo chưa sẵn sàng, vui lòng thử lại sau");
        }

        List<Map<String, Object>> contents = new ArrayList<>();
        for (ChatTurn turn : history) {
            contents.add(Map.of(
                    "role", turn.role() == ChatTurn.Role.ASSISTANT ? "model" : "user",
                    "parts", List.of(Map.of("text", turn.text()))));
        }
        String userTurn = (context == null || context.isBlank())
                ? "Thông tin tham khảo: (không tìm thấy nội dung liên quan)\n\nCâu hỏi: " + question
                : "Thông tin tham khảo:\n" + context + "\n\nCâu hỏi: " + question;
        // The lighter chat model follows the system prompt's language-matching rule loosely on
        // its own (it tended to answer in Vietnamese even for clearly English questions) — a
        // short, explicit per-turn reminder fixes that reliably where the system prompt alone
        // didn't.
        if (looksEnglish(question)) {
            userTurn += "\n\n(Answer in English.)";
        }
        contents.add(Map.of("role", "user", "parts", List.of(Map.of("text", userTurn))));

        // No maxOutputTokens cap: see class-level note on the chat-model choice — the configured
        // model here is a non-"thinking" flash-lite model, so there's no hidden token budget to
        // collide with a cap; GeminiReceiptExtractor has the same omission for its own model.
        Map<String, Object> body = Map.of(
                "system_instruction", Map.of("parts", List.of(Map.of("text", SYSTEM_PROMPT))),
                "contents", contents,
                "generationConfig", Map.of("temperature", 0.6));

        return generate(body);
    }

    private String generate(Map<String, Object> body) {
        String lastError = null;
        for (String candidate : models) {
            try {
                return call(candidate, body);
            } catch (HttpClientErrorException.TooManyRequests | HttpClientErrorException.NotFound
                     | HttpServerErrorException e) {
                lastError = "HTTP " + e.getStatusCode().value();
                log.warn("[Chatbot][Gemini] Model {} unavailable ({}) — trying next model", candidate, lastError);
            } catch (RestClientResponseException e) {
                log.warn("[Chatbot][Gemini] Model {} HTTP {}: {}", candidate, e.getStatusCode().value(),
                        truncate(e.getResponseBodyAsString()));
                throw new AiUnavailableException("Trợ lý ảo đang quá tải, vui lòng thử lại sau");
            } catch (ResourceAccessException e) {
                lastError = "timeout";
                log.warn("[Chatbot][Gemini] Model {} network error / timeout — trying next model", candidate);
            } catch (RestClientException e) {
                lastError = "client error: " + e.getMessage();
                log.warn("[Chatbot][Gemini] Model {} response parsing failed ({}) — trying next model",
                        candidate, e.getMessage());
            }
        }
        log.warn("[Chatbot][Gemini] All models failed {} (last: {})", models, lastError);
        throw new AiUnavailableException("Trợ lý ảo đang quá tải, vui lòng thử lại sau");
    }

    private String call(String modelName, Map<String, Object> body) {
        JsonNode response = restClient.post()
                .uri("/models/{model}:generateContent", modelName)
                .header("x-goog-api-key", apiKey)
                .body(body)
                .retrieve()
                .body(JsonNode.class);

        JsonNode textNode = response == null ? null
                : response.path("candidates").path(0).path("content").path("parts").path(0).path("text");
        if (textNode == null || textNode.isMissingNode() || textNode.asText().isBlank()) {
            log.warn("[Chatbot][Gemini] Empty response from {}: {}", modelName, truncate(String.valueOf(response)));
            throw new AiUnavailableException("Trợ lý ảo không trả về kết quả, vui lòng thử lại sau");
        }
        return textNode.asText();
    }

    private static String truncate(String s) {
        return s == null || s.length() <= 500 ? s : s.substring(0, 500) + "…";
    }

    /** Same heuristic as {@code MockChatProvider}: no Vietnamese diacritics => treat as English. */
    private static boolean looksEnglish(String text) {
        return !text.isBlank() && text.codePoints().noneMatch(cp -> {
            char c = (char) cp;
            return "àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ"
                    .indexOf(Character.toLowerCase(c)) >= 0;
        });
    }
}
