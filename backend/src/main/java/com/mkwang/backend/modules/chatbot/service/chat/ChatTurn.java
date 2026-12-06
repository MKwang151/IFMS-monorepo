package com.mkwang.backend.modules.chatbot.service.chat;

/** One turn of prior conversation, sent by the frontend to give the model short-term memory. */
public record ChatTurn(Role role, String text) {
    public enum Role { USER, ASSISTANT }
}
