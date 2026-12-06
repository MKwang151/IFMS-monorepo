package com.mkwang.backend.modules.chatbot.dto.response;

/** Deliberately minimal — no provider/model field, the frontend must never see what's behind this. */
public record ChatbotAskResponse(String reply) {
}
