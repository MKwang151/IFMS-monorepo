package com.mkwang.backend.modules.chatbot.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.mkwang.backend.common.exception.AiQuotaExceededException;
import com.mkwang.backend.common.exception.AiUnavailableException;
import com.mkwang.backend.modules.chatbot.dto.response.ChatbotAskResponse;
import com.mkwang.backend.modules.chatbot.entity.KnowledgeChunk;
import com.mkwang.backend.modules.chatbot.repository.KnowledgeChunkRepository;
import com.mkwang.backend.modules.chatbot.service.chat.ChatProvider;
import com.mkwang.backend.modules.chatbot.service.chat.ChatTurn;
import com.mkwang.backend.modules.chatbot.service.embedding.EmbeddingProvider;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.stream.Collectors;

@Slf4j
@Service
public class ChatbotQueryServiceImpl implements ChatbotQueryService {

    private static final String QUOTA_KEY = "chatbot:quota:%d:%s";
    private static final DateTimeFormatter QUOTA_DAY = DateTimeFormatter.ofPattern("yyyyMMdd");

    private record CachedChunk(String sourceDoc, String heading, String content, float[] embedding) {
    }

    private final KnowledgeChunkRepository knowledgeChunkRepository;
    private final List<EmbeddingProvider> embeddingProviders;
    private final List<ChatProvider> chatProviders;
    private final ObjectMapper objectMapper;
    private final StringRedisTemplate redisTemplate;

    private final boolean enabled;
    private final String provider;
    private final long maxCallsPerDay;
    private final int topK;

    private volatile List<CachedChunk> cache;
    private final Object cacheLock = new Object();

    public ChatbotQueryServiceImpl(
            KnowledgeChunkRepository knowledgeChunkRepository,
            List<EmbeddingProvider> embeddingProviders,
            List<ChatProvider> chatProviders,
            ObjectMapper objectMapper,
            StringRedisTemplate redisTemplate,
            @Value("${app.chatbot.enabled}") boolean enabled,
            @Value("${app.chatbot.provider}") String provider,
            @Value("${app.chatbot.max-calls-per-user-per-day}") long maxCallsPerDay,
            @Value("${app.chatbot.top-k}") int topK) {
        this.knowledgeChunkRepository = knowledgeChunkRepository;
        this.embeddingProviders = embeddingProviders;
        this.chatProviders = chatProviders;
        this.objectMapper = objectMapper;
        this.redisTemplate = redisTemplate;
        this.enabled = enabled;
        this.provider = provider;
        this.maxCallsPerDay = maxCallsPerDay;
        this.topK = topK;
    }

    @Override
    @Transactional(readOnly = true)
    @PreAuthorize("hasAuthority('CHATBOT_USE')")
    public ChatbotAskResponse ask(Long userId, String question, List<ChatTurn> history) {
        if (!enabled) {
            throw new AiUnavailableException("Trợ lý ảo hiện đang tắt, vui lòng thử lại sau");
        }
        consumeQuota(userId);

        EmbeddingProvider embedder = resolve(embeddingProviders, EmbeddingProvider::provider, EmbeddingProvider::isConfigured);
        ChatProvider chatProvider = resolve(chatProviders, ChatProvider::provider, ChatProvider::isConfigured);

        float[] queryEmbedding = embedder.embed(question);
        List<CachedChunk> chunks = loadedCache();
        String context = buildContext(chunks, queryEmbedding);

        String reply = chatProvider.reply(context, history == null ? List.of() : history, question);
        return new ChatbotAskResponse(reply);
    }

    @Override
    public void invalidateCache() {
        synchronized (cacheLock) {
            cache = null;
        }
    }

    private List<CachedChunk> loadedCache() {
        List<CachedChunk> local = cache;
        if (local != null) {
            return local;
        }
        synchronized (cacheLock) {
            if (cache == null) {
                cache = knowledgeChunkRepository.findAll().stream()
                        .map(this::toCached)
                        .collect(Collectors.toList());
                log.info("[Chatbot] Loaded {} knowledge chunks into memory", cache.size());
            }
            return cache;
        }
    }

    private CachedChunk toCached(KnowledgeChunk chunk) {
        float[] embedding;
        try {
            embedding = objectMapper.readValue(chunk.getEmbedding(), float[].class);
        } catch (Exception e) {
            embedding = new float[0];
        }
        return new CachedChunk(chunk.getSourceDoc(), chunk.getHeading(), chunk.getContent(), embedding);
    }

    private String buildContext(List<CachedChunk> chunks, float[] queryEmbedding) {
        if (chunks.isEmpty()) {
            return "";
        }
        record Scored(CachedChunk chunk, double score) {
        }
        List<Scored> ranked = new ArrayList<>(chunks.size());
        for (CachedChunk chunk : chunks) {
            ranked.add(new Scored(chunk, cosineSimilarity(queryEmbedding, chunk.embedding())));
        }
        ranked.sort(Comparator.comparingDouble(Scored::score).reversed());
        if (log.isDebugEnabled()) {
            ranked.stream().limit(topK).forEach(s -> log.debug("[Chatbot] retrieved score={} doc={} heading={}",
                    String.format("%.4f", s.score()), s.chunk().sourceDoc(), s.chunk().heading()));
        }

        StringBuilder sb = new StringBuilder();
        int limit = Math.min(topK, ranked.size());
        for (int i = 0; i < limit; i++) {
            CachedChunk chunk = ranked.get(i).chunk();
            if (i > 0) {
                sb.append("\n---\n");
            }
            if (chunk.heading() != null && !chunk.heading().isBlank()) {
                sb.append("### ").append(chunk.heading()).append('\n');
            }
            sb.append(chunk.content());
        }
        return sb.toString();
    }

    private static double cosineSimilarity(float[] a, float[] b) {
        if (a.length == 0 || b.length == 0 || a.length != b.length) {
            return -1;
        }
        double dot = 0, normA = 0, normB = 0;
        for (int i = 0; i < a.length; i++) {
            dot += (double) a[i] * b[i];
            normA += (double) a[i] * a[i];
            normB += (double) b[i] * b[i];
        }
        if (normA == 0 || normB == 0) {
            return -1;
        }
        return dot / (Math.sqrt(normA) * Math.sqrt(normB));
    }

    private <T> T resolve(List<T> candidates, java.util.function.Function<T, String> providerOf,
                          java.util.function.Predicate<T> configuredOf) {
        return candidates.stream()
                .filter(c -> providerOf.apply(c).equalsIgnoreCase(provider) && configuredOf.test(c))
                .findFirst()
                .or(() -> candidates.stream().filter(c -> "mock".equalsIgnoreCase(providerOf.apply(c))).findFirst())
                .orElseThrow(() -> new AiUnavailableException("Trợ lý ảo chưa sẵn sàng, vui lòng thử lại sau"));
    }

    // ── Quota (Redis, same pattern as ReceiptExtractionServiceImpl) ──────────

    private void consumeQuota(Long userId) {
        String key = QUOTA_KEY.formatted(userId, LocalDate.now().format(QUOTA_DAY));
        Long used = redisTemplate.opsForValue().increment(key);
        if (used != null && used == 1L) {
            redisTemplate.expire(key, Duration.ofDays(2));
        }
        if (used != null && used > maxCallsPerDay) {
            redisTemplate.opsForValue().decrement(key);
            throw new AiQuotaExceededException(
                    "Bạn đã hỏi trợ lý ảo " + maxCallsPerDay + " lần hôm nay, vui lòng thử lại vào ngày mai");
        }
    }
}
