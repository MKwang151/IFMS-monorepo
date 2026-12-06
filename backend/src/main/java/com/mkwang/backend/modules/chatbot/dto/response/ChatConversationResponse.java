package com.mkwang.backend.modules.chatbot.dto.response;

import java.time.LocalDateTime;

public record ChatConversationResponse(Long id, String title, LocalDateTime createdAt, LocalDateTime updatedAt) {
}
