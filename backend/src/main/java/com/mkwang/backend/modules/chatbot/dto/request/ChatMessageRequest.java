package com.mkwang.backend.modules.chatbot.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
public class ChatMessageRequest {

    /** Null to start a new conversation. */
    private Long conversationId;

    @NotBlank
    @Size(max = 2000)
    private String message;
}
