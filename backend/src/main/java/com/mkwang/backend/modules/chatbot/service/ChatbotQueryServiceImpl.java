package com.mkwang.backend.modules.chatbot.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.mkwang.backend.modules.chatbot.entity.KnowledgeChunk;
import com.mkwang.backend.modules.chatbot.repository.KnowledgeChunkRepository;
import com.mkwang.backend.modules.chatbot.service.embedding.EmbeddingProvider;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.text.Normalizer;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Hybrid retrieval: cosine similarity on the stored embeddings (when the query can be embedded by
 * the same provider that built the index) plus a keyword-overlap score, so retrieval keeps working
 * when the embedding service is unavailable. A chunk is "relevant" only above a threshold.
 */
@Slf4j
@Service
public class ChatbotQueryServiceImpl implements ChatbotQueryService {

    private static final Set<String> STOPWORDS = Set.of(
            "là", "của", "và", "có", "không", "cho", "tôi", "mình", "bạn", "thì", "sao", "như", "thế", "nào",
            "gì", "được", "các", "những", "một", "này", "đó", "khi", "để", "với", "trong", "về", "ở", "làm",
            "ạ", "nhé", "vậy", "hãy", "cách", "muốn", "cần", "bao", "nhiêu", "ai", "em", "anh", "chị", "đi",
            "ra", "vào", "lên", "thể", "nếu", "hay", "hoặc", "nên", "phải", "rồi", "đã", "sẽ", "đang", "the",
            "a", "an", "is", "are", "how", "what", "do", "i", "to", "of", "in", "my", "can", "for", "and", "it");

    private record CachedChunk(String sourceDoc, String heading, String content, float[] embedding,
                               String embeddingProvider, Set<String> words, Set<String> headWords) {
    }

    private final KnowledgeChunkRepository knowledgeChunkRepository;
    private final List<EmbeddingProvider> embeddingProviders;
    private final ObjectMapper objectMapper;
    private final int topK;
    private final double minSimilarity;
    private final double minKeywordOverlap;

    private volatile List<CachedChunk> cache;
    private final Object cacheLock = new Object();
    private final Map<String, String> documentTitles = new ConcurrentHashMap<>();

    public ChatbotQueryServiceImpl(
            KnowledgeChunkRepository knowledgeChunkRepository,
            List<EmbeddingProvider> embeddingProviders,
            ObjectMapper objectMapper,
            @Value("${app.chatbot.top-k}") int topK,
            @Value("${app.chatbot.min-similarity}") double minSimilarity,
            @Value("${app.chatbot.min-keyword-overlap}") double minKeywordOverlap) {
        this.knowledgeChunkRepository = knowledgeChunkRepository;
        this.embeddingProviders = embeddingProviders;
        this.objectMapper = objectMapper;
        this.topK = topK;
        this.minSimilarity = minSimilarity;
        this.minKeywordOverlap = minKeywordOverlap;
    }

    @Override
    public List<RetrievedChunk> retrieve(String question) {
        List<CachedChunk> chunks = loadedCache();
        if (chunks.isEmpty() || question == null || question.isBlank()) {
            return List.of();
        }
        Set<String> queryWords = words(question);
        float[] queryEmbedding = embedQuietly(question, chunks.get(0).embeddingProvider());
        boolean mockEmbedding = "mock".equalsIgnoreCase(chunks.get(0).embeddingProvider());

        record Scored(CachedChunk chunk, double cosine, double overlap, double rank) {
        }
        // Rare terms ("bảng_lương") matter more than ones found everywhere ("quy", "trình"): inverse document frequency.
        Map<String, Double> idf = new HashMap<>();
        for (String t : queryWords) {
            long df = chunks.stream().filter(c -> c.words().contains(t)).count();
            idf.put(t, Math.log(1.0 + (double) chunks.size() / (df + 1)));
        }
        Map<String, Set<String>> titleWords = new HashMap<>();
        List<Scored> scored = new ArrayList<>();
        for (CachedChunk c : chunks) {
            double cosine = queryEmbedding == null ? -1 : cosineSimilarity(queryEmbedding, c.embedding());
            double overlap = overlap(queryWords, c.words(), idf);
            // Terms found in the section heading / document title break ties between sections that all
            // mention the same words ("tạm ứng" appears in many documents).
            double headBonus = 0.3 * overlap(queryWords, c.headWords(), idf)
                    // the document's own title breaks remaining ties (a how-to doc beats one that only mentions it)
                    + 0.1 * overlap(queryWords, titleWords.computeIfAbsent(c.sourceDoc(), d -> words(documentTitle(d))), idf);
            // Bag-of-words mock vectors are not semantic: rank on keyword overlap there
            double rank = (queryEmbedding == null || mockEmbedding) ? overlap + headBonus
                    : Math.max(cosine, overlap * 0.8) + headBonus * 0.5;
            scored.add(new Scored(c, cosine, overlap, rank));
        }
        scored.sort(Comparator.comparingDouble(Scored::rank).reversed());

        List<RetrievedChunk> result = new ArrayList<>();
        for (Scored s : scored) {
            if (result.size() >= topK) {
                break;
            }
            boolean semanticHit = queryEmbedding != null && !mockEmbedding && s.cosine() >= minSimilarity;
            boolean keywordHit = s.overlap() >= minKeywordOverlap;
            if (!semanticHit && !keywordHit) {
                continue;
            }
            CachedChunk c = s.chunk();
            result.add(new RetrievedChunk(c.sourceDoc(), documentTitle(c.sourceDoc()), c.heading(), c.content(), s.rank()));
        }
        if (log.isDebugEnabled()) {
            scored.stream().limit(5).forEach(s -> log.debug("[Chatbot] cos={} kw={} doc={} heading={}",
                    String.format("%.3f", s.cosine()), String.format("%.3f", s.overlap()),
                    s.chunk().sourceDoc(), s.chunk().heading()));
        }
        return result;
    }

    @Override
    public void invalidateCache() {
        synchronized (cacheLock) {
            cache = null;
        }
    }

    private float[] embedQuietly(String question, String indexProvider) {
        EmbeddingProvider embedder = embeddingProviders.stream()
                .filter(e -> e.provider().equalsIgnoreCase(indexProvider) && e.isConfigured())
                .findFirst().orElse(null);
        if (embedder == null) {
            return null;
        }
        try {
            return embedder.embed(question);
        } catch (RuntimeException e) {
            log.warn("[Chatbot] Query embedding unavailable, using keyword retrieval: {}", e.getMessage());
            return null;
        }
    }

    private List<CachedChunk> loadedCache() {
        List<CachedChunk> local = cache;
        if (local != null) {
            return local;
        }
        synchronized (cacheLock) {
            if (cache == null) {
                cache = knowledgeChunkRepository.findAll().stream().map(this::toCached).toList();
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
        String text = (chunk.getHeading() == null ? "" : chunk.getHeading() + " ") + chunk.getContent()
                + " " + documentTitle(chunk.getSourceDoc());
        String head = (chunk.getHeading() == null ? "" : chunk.getHeading()) + " " + documentTitle(chunk.getSourceDoc());
        return new CachedChunk(chunk.getSourceDoc(), chunk.getHeading(), chunk.getContent(), embedding,
                chunk.getEmbeddingProvider() == null ? "mock" : chunk.getEmbeddingProvider(), words(text), words(head));
    }

    /** Title = first "# " heading of the document, falling back to the file name. */
    private String documentTitle(String sourceDoc) {
        return documentTitles.computeIfAbsent(sourceDoc, doc -> {
            try {
                Resource r = new PathMatchingResourcePatternResolver().getResource("classpath:chatbot-knowledge/" + doc);
                for (String line : r.getContentAsString(StandardCharsets.UTF_8).split("\n")) {
                    if (line.startsWith("# ")) {
                        return line.substring(2).strip();
                    }
                }
            } catch (Exception ignored) {
                // fall through
            }
            return doc.replace(".md", "").replace('-', ' ');
        });
    }

    /** Content words plus bigrams of adjacent content words ("tạm ứng" → "tạm", "ứng", "tạm_ứng"). */
    static Set<String> words(String text) {
        String normalized = Normalizer.normalize(text.toLowerCase(Locale.ROOT), Normalizer.Form.NFC)
                .replaceAll("[^\\p{L}\\p{N}\\s]", " ");
        Set<String> out = new HashSet<>();
        String prev = null;
        for (String w : normalized.split("\\s+")) {
            boolean content = w.length() >= 2 && !STOPWORDS.contains(w);
            if (content) {
                out.add(w);
                if (prev != null) out.add(prev + "_" + w);
            }
            prev = content ? w : null;
        }
        return out;
    }

    /** Weighted share of the question's terms found in the chunk; a matching bigram (phrase) counts double. */
    private static double overlap(Set<String> query, Set<String> chunk, Map<String, Double> idf) {
        if (query.isEmpty()) {
            return 0;
        }
        double total = 0, hits = 0;
        for (String t : query) {
            double w = (t.indexOf('_') >= 0 ? 2 : 1) * idf.getOrDefault(t, 1.0);
            total += w;
            if (chunk.contains(t)) hits += w;
        }
        return hits / total;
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
        return normA == 0 || normB == 0 ? -1 : dot / (Math.sqrt(normA) * Math.sqrt(normB));
    }
}
