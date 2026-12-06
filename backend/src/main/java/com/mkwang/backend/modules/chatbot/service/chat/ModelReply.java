package com.mkwang.backend.modules.chatbot.service.chat;

import java.util.List;

/** Either a final {@code text} (toolCalls empty) or tool calls to run; {@code raw} = provider parts to echo back. */
public record ModelReply(String text, List<ToolCall> toolCalls, Object raw) {

    public static ModelReply text(String text) { return new ModelReply(text, List.of(), null); }

    public boolean hasToolCalls() { return toolCalls != null && !toolCalls.isEmpty(); }
}
