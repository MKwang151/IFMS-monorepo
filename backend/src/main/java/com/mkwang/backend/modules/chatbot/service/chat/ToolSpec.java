package com.mkwang.backend.modules.chatbot.service.chat;

import java.util.Map;

public record ToolSpec(String name, String description, Map<String, Object> parameters) { }
