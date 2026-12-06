package com.mkwang.backend.modules.chatbot.service.tool;

import com.mkwang.backend.modules.chatbot.dto.response.ChatActionResponse;

import java.util.List;

/**
 * @param data    compact JSON-serializable data given to the model (treated as data, not instructions)
 * @param text    ready-made Vietnamese answer used when the model is unavailable (rule-based mode)
 * @param actions action cards to show with the answer
 */
public record ToolResult(Object data, String text, List<ChatActionResponse> actions) {

    public static ToolResult of(Object data, String text) {
        return new ToolResult(data, text, List.of());
    }
}
