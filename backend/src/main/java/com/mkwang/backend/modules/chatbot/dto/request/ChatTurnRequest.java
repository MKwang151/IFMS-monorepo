package com.mkwang.backend.modules.chatbot.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
public class ChatTurnRequest {

    @NotNull
    private Role role;

    @NotBlank
    private String text;

    public enum Role { USER, ASSISTANT }
}
