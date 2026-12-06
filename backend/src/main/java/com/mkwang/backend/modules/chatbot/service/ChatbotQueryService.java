package com.mkwang.backend.modules.chatbot.service;

import com.mkwang.backend.modules.chatbot.dto.response.ChatbotAskResponse;
import com.mkwang.backend.modules.chatbot.service.chat.ChatTurn;

import java.util.List;

public interface ChatbotQueryService {

    ChatbotAskResponse ask(Long userId, String question, List<ChatTurn> history);

    /** Drops the cached chunk set so the next ask() reloads from DB (called after reindex). */
    void invalidateCache();
}
