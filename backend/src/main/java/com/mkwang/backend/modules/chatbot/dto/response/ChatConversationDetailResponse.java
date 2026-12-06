package com.mkwang.backend.modules.chatbot.dto.response;

import java.util.List;

public record ChatConversationDetailResponse(Long id, String title, List<ChatMessageResponse> messages) {
}
