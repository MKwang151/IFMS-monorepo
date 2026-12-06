package com.mkwang.backend.modules.chatbot.dto.response;

/** Result of sending one message: the conversation it belongs to and the assistant's reply. */
public record ChatReplyResponse(Long conversationId, String conversationTitle, ChatMessageResponse reply) {
}
