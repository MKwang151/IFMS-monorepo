package com.mkwang.backend.modules.chatbot.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.mkwang.backend.modules.chatbot.entity.KnowledgeChunk;
import com.mkwang.backend.modules.chatbot.repository.KnowledgeChunkRepository;
import com.mkwang.backend.modules.chatbot.service.embedding.EmbeddingProvider;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.Collectors;

@Slf4j
@Service
public class ChatbotIngestServiceImpl implements ChatbotIngestService {

    private static final String CORPUS_PATTERN = "classpath:chatbot-knowledge/*.md";

    private final KnowledgeChunkRepository knowledgeChunkRepository;
    private final ChunkingService chunkingService;
    private final List<EmbeddingProvider> embeddingProviders;
    private final ObjectMapper objectMapper;
    private final String provider;

    public ChatbotIngestServiceImpl(
            KnowledgeChunkRepository knowledgeChunkRepository,
            ChunkingService chunkingService,
            List<EmbeddingProvider> embeddingProviders,
            ObjectMapper objectMapper,
            @Value("${app.chatbot.provider}") String provider) {
        this.knowledgeChunkRepository = knowledgeChunkRepository;
        this.chunkingService = chunkingService;
        this.embeddingProviders = embeddingProviders;
        this.objectMapper = objectMapper;
        this.provider = provider;
    }

    @Override
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    @PreAuthorize("hasAuthority('SYSTEM_CONFIG_MANAGE')")
    public int reindex() {
        return doReindex();
    }

    // No @PreAuthorize: DataInitializer runs with no authenticated principal at all, so a secured
    // method would reject it outright — DataInitializer never calls through the secured Service
    // layer anywhere else in this codebase either, only repositories directly. REQUIRES_NEW: this
    // runs inside DataInitializer's own @Transactional run() on first startup, and a slow or failed
    // Gemini call here must only roll back this method's own work, never mark DataInitializer's
    // ambient transaction rollback-only and take down all of role/department/user seeding with it.
    @Override
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public int reindexForStartup() {
        return doReindex();
    }

    private record PendingChunk(String sourceDoc, String heading, int index, String content) {
    }

    private List<PendingChunk> readCorpus() {
        List<Resource> resources;
        try {
            resources = List.of(new PathMatchingResourcePatternResolver().getResources(CORPUS_PATTERN));
        } catch (IOException e) {
            log.warn("[Chatbot] Could not list knowledge corpus: {}", e.getMessage());
            return List.of();
        }
        List<PendingChunk> pending = new ArrayList<>();
        for (Resource resource : resources) {
            String fileName = resource.getFilename();
            try {
                String markdown = resource.getContentAsString(StandardCharsets.UTF_8);
                List<ChunkingService.Chunk> chunks = chunkingService.chunk(markdown);
                for (int i = 0; i < chunks.size(); i++) {
                    ChunkingService.Chunk chunk = chunks.get(i);
                    pending.add(new PendingChunk(fileName, chunk.heading(), i, chunk.content()));
                }
            } catch (IOException e) {
                log.warn("[Chatbot] Could not read knowledge doc {}: {}", fileName, e.getMessage());
            }
        }
        pending.sort(java.util.Comparator.comparing(PendingChunk::sourceDoc).thenComparingInt(PendingChunk::index));
        return pending;
    }

    private int doReindex() {
        EmbeddingProvider embedder = resolveEmbedder();
        List<PendingChunk> pending = readCorpus();
        if (pending.isEmpty()) {
            log.warn("[Chatbot] No knowledge documents found at {}", CORPUS_PATTERN);
            return 0;
        }

        List<String> texts = pending.stream()
                .map(p -> (p.heading() == null ? "" : p.heading() + "\n") + p.content())
                .collect(Collectors.toList());
        List<float[]> embeddings;
        try {
            embeddings = embedder.embedBatch(texts);
        } catch (RuntimeException e) {
            // Rate limit / outage at index time must not leave the assistant without documents: index with the
            // offline embedder (retrieval then ranks by keywords). The next startup or /admin/chatbot/reindex
            // retries the real embedder because isUpToDate() sees the provider mismatch.
            EmbeddingProvider offline = embeddingProviders.stream()
                    .filter(x -> "mock".equalsIgnoreCase(x.provider())).findFirst().orElse(null);
            if (offline == null || offline == embedder) throw e;
            log.warn("[Chatbot] Embedding unavailable while indexing ({}), falling back to keyword index", e.getMessage());
            embedder = offline;
            embeddings = embedder.embedBatch(texts);
        }

        knowledgeChunkRepository.deleteAllInBatch();

        List<KnowledgeChunk> entities = new ArrayList<>(pending.size());
        for (int i = 0; i < pending.size(); i++) {
            PendingChunk p = pending.get(i);
            entities.add(KnowledgeChunk.builder()
                    .sourceDoc(p.sourceDoc())
                    .heading(p.heading())
                    .chunkIndex(p.index())
                    .content(p.content())
                    .tokenCount(Math.max(1, p.content().length() / 4))
                    .embedding(toJson(embeddings.get(i)))
                    .embeddingProvider(embedder.provider())
                    .build());
        }
        knowledgeChunkRepository.saveAll(entities);
        log.info("[Chatbot] Reindexed {} chunks (embedding={})", entities.size(), embedder.provider());
        return entities.size();
    }

    @Override
    @Transactional(readOnly = true)
    public boolean isUpToDate() {
        String active = resolveEmbedder().provider();
        List<KnowledgeChunk> stored = knowledgeChunkRepository.findAll().stream()
                .sorted(java.util.Comparator.comparing(KnowledgeChunk::getSourceDoc)
                        .thenComparingInt(KnowledgeChunk::getChunkIndex))
                .toList();
        List<PendingChunk> current = readCorpus();
        if (stored.isEmpty() || stored.size() != current.size()) {
            return false;
        }
        for (int i = 0; i < stored.size(); i++) {
            KnowledgeChunk k = stored.get(i);
            PendingChunk p = current.get(i);
            if (!active.equalsIgnoreCase(k.getEmbeddingProvider()) || !k.getSourceDoc().equals(p.sourceDoc())
                    || !k.getContent().equals(p.content())) {
                return false;
            }
        }
        return true;
    }

    private EmbeddingProvider resolveEmbedder() {
        return embeddingProviders.stream()
                .filter(e -> e.provider().equalsIgnoreCase(provider) && e.isConfigured())
                .findFirst()
                .orElseGet(() -> embeddingProviders.stream()
                        .filter(e -> "mock".equalsIgnoreCase(e.provider()))
                        .findFirst()
                        .orElseThrow(() -> new com.mkwang.backend.common.exception.InternalSystemException(
                                "Không có nhà cung cấp embedding nào khả dụng")));
    }

    private String toJson(float[] values) {
        try {
            return objectMapper.writeValueAsString(values);
        } catch (Exception e) {
            throw new com.mkwang.backend.common.exception.InternalSystemException(
                    "Không thể lưu dữ liệu trợ lý ảo: " + e.getMessage());
        }
    }
}
