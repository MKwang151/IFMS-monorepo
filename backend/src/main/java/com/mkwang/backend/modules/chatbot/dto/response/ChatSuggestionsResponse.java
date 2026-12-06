package com.mkwang.backend.modules.chatbot.dto.response;

import java.util.List;

/** Role-based starter questions + today's remaining quota. */
public record ChatSuggestionsResponse(List<String> suggestions, int maxCallsPerDay, int remainingToday) {
}
