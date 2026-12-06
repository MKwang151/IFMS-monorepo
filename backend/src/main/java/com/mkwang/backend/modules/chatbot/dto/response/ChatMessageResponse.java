package com.mkwang.backend.modules.chatbot.dto.response;

import lombok.Builder;
import lombok.Getter;

import java.time.LocalDateTime;
import java.util.List;

@Getter
@Builder
public class ChatMessageResponse {
    private Long id;
    private String role;
    private String content;
    private List<ChatSourceResponse> sources;
    private List<ChatActionResponse> actions;
    /** AI, RULE (simple data answer while the assistant is busy) or FIXED. */
    private String answerMode;
    private LocalDateTime createdAt;
}
