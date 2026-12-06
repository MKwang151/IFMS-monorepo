package com.mkwang.backend.modules.chatbot.repository;

import com.mkwang.backend.modules.chatbot.entity.ChatMessage;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface ChatMessageRepository extends JpaRepository<ChatMessage, Long> {

    List<ChatMessage> findByConversationIdOrderByIdAsc(Long conversationId);

    /** Newest first — caller reverses for prompt order. */
    List<ChatMessage> findByConversationIdOrderByIdDesc(Long conversationId, Pageable pageable);

    void deleteByConversationId(Long conversationId);
}
