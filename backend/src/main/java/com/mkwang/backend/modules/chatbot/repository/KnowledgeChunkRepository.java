package com.mkwang.backend.modules.chatbot.repository;

import com.mkwang.backend.modules.chatbot.entity.KnowledgeChunk;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

@Repository
public interface KnowledgeChunkRepository extends JpaRepository<KnowledgeChunk, Long> {
}
