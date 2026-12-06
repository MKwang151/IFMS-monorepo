package com.mkwang.backend.modules.chatbot.service.chat;

import java.util.List;

/**
 * Provider-neutral conversation entry.
 * <ul>
 *   <li>USER / ASSISTANT: plain text turns</li>
 *   <li>TOOL_CALLS: the engine asked for tools; {@code raw} keeps the provider's own parts so they can
 *   be echoed back verbatim (some engines require their opaque signatures to be returned)</li>
 *   <li>TOOL_RESULTS: results of those calls</li>
 * </ul>
 */
public record ModelMessage(Kind kind, String text, List<ToolCall> calls, List<ToolOutput> results, Object raw) {

    public enum Kind { USER, ASSISTANT, TOOL_CALLS, TOOL_RESULTS }

    /** @param data JSON-serializable tool data; @param fallbackText ready-made answer for the offline engine */
    public record ToolOutput(String name, Object data, String fallbackText) { }

    public static ModelMessage user(String text) { return new ModelMessage(Kind.USER, text, List.of(), List.of(), null); }
    public static ModelMessage assistant(String text) { return new ModelMessage(Kind.ASSISTANT, text, List.of(), List.of(), null); }
    public static ModelMessage toolCalls(List<ToolCall> calls, Object raw) { return new ModelMessage(Kind.TOOL_CALLS, null, calls, List.of(), raw); }
    public static ModelMessage toolResults(List<ToolOutput> results) { return new ModelMessage(Kind.TOOL_RESULTS, null, List.of(), results, null); }
}
