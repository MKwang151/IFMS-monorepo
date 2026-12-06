package com.mkwang.backend.modules.chatbot.service.tool;

import java.util.Map;
import java.util.Set;

/**
 * A predefined, read-only data tool the assistant may call (no text-to-SQL). Every tool calls an
 * existing Service of its domain with the current user taken from the SecurityContext — so the
 * same @PreAuthorize / ownership checks as the web UI apply. No tool accepts a userId argument.
 */
public interface ChatTool {

    String name();

    /** Vietnamese description shown to the model. */
    String description();

    /** JSON-schema-like parameter definition (OBJECT with properties), or an empty map. */
    Map<String, Object> parameters();

    /** Authorities of which the user needs at least one for this tool to be offered. */
    Set<String> requiredAnyAuthority();

    /** Short human name of the data, used in polite refusals ("số dư quỹ công ty"). */
    String dataLabel();

    ToolResult execute(Map<String, Object> args, ToolContext context);

    default boolean availableFor(Set<String> authorities) {
        return requiredAnyAuthority().stream().anyMatch(authorities::contains);
    }
}
