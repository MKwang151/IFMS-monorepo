package com.mkwang.backend.modules.chatbot.service.chat;

import java.util.Map;

public record ToolCall(String name, Map<String, Object> args) { }
