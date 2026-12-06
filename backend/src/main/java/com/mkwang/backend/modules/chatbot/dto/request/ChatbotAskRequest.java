package com.mkwang.backend.modules.chatbot.dto.request;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.Setter;

import java.util.List;

@Getter
@Setter
public class ChatbotAskRequest {

    @NotBlank
    @Size(max = 2000)
    private String message;

    /** Last few turns of this conversation, oldest first — the frontend keeps history client-side. */
    @Valid
    @Size(max = 12)
    private List<ChatTurnRequest> history;
}
