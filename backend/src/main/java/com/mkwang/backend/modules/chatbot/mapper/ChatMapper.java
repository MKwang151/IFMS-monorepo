package com.mkwang.backend.modules.chatbot.mapper;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.mkwang.backend.modules.chatbot.dto.response.*;
import com.mkwang.backend.modules.chatbot.entity.ChatConversation;
import com.mkwang.backend.modules.chatbot.entity.ChatMessage;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.util.List;

@Slf4j
@Component
@RequiredArgsConstructor
public class ChatMapper {

    private final ObjectMapper objectMapper;

    public ChatConversationResponse toConversation(ChatConversation c) {
        return new ChatConversationResponse(c.getId(), c.getTitle(), c.getCreatedAt(), c.getUpdatedAt());
    }

    public ChatMessageResponse toMessage(ChatMessage m) {
        return ChatMessageResponse.builder()
                .id(m.getId())
                .role(m.getRole().name())
                .content(m.getContent())
                .sources(readList(m.getSources(), new TypeReference<List<ChatSourceResponse>>() { }))
                .actions(readList(m.getActions(), new TypeReference<List<ChatActionResponse>>() { }))
                .answerMode(m.getAnswerMode())
                .createdAt(m.getCreatedAt())
                .build();
    }

    public String writeJson(List<?> values) {
        if (values == null || values.isEmpty()) return null;
        try {
            return objectMapper.writeValueAsString(values);
        } catch (Exception e) {
            log.warn("[Chatbot] Could not serialize message metadata: {}", e.getMessage());
            return null;
        }
    }

    private <T> List<T> readList(String json, TypeReference<List<T>> type) {
        if (json == null || json.isBlank()) return List.of();
        try {
            return objectMapper.readValue(json, type);
        } catch (Exception e) {
            log.warn("[Chatbot] Could not read message metadata: {}", e.getMessage());
            return List.of();
        }
    }
}
