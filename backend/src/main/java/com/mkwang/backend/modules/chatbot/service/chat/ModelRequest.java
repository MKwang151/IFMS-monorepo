package com.mkwang.backend.modules.chatbot.service.chat;

import com.mkwang.backend.modules.chatbot.service.RetrievedChunk;

import java.util.List;

/**
 * @param systemPrompt rules + persona
 * @param messages     conversation, oldest first; the current user message is the last USER entry
 * @param tools        tools the current user may call (already filtered by permission)
 * @param documents    retrieved knowledge for the current question, numbered [1..n] in that order
 */
public record ModelRequest(String systemPrompt, List<ModelMessage> messages, List<ToolSpec> tools,
                           List<RetrievedChunk> documents) {
}
