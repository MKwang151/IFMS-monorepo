package com.mkwang.backend.modules.chatbot.entity;

import com.mkwang.backend.common.base.BaseEntity;
import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

/**
 * One chunk of a self-authored knowledge document plus its embedding vector, used by the
 * RAG chatbot. The embedding is a JSON array of floats (no pgvector extension available on the
 * project's postgres image) — similarity search is a brute-force cosine comparison in
 * {@code ChatbotQueryServiceImpl}, which is fast enough for this corpus size.
 */
@Entity
@Table(name = "knowledge_chunks")
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class KnowledgeChunk extends BaseEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "source_doc", nullable = false, length = 200)
    private String sourceDoc;

    @Column(name = "heading", length = 300)
    private String heading;

    @Column(name = "chunk_index", nullable = false)
    private int chunkIndex;

    @Column(name = "content", nullable = false, columnDefinition = "text")
    private String content;

    @Column(name = "token_count", nullable = false)
    private int tokenCount;

    /** JSON array of floats, e.g. "[0.012,-0.034,...]". */
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "embedding", nullable = false, columnDefinition = "jsonb")
    private String embedding;

    /** Which embedding provider produced {@link #embedding} ("gemini" / "mock"). */
    @Column(name = "embedding_provider", length = 30)
    private String embeddingProvider;
}
