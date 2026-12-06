package com.mkwang.backend.modules.chatbot.service;

import com.mkwang.backend.common.dto.PageResponse;
import com.mkwang.backend.modules.chatbot.dto.request.ChatMessageRequest;
import com.mkwang.backend.modules.chatbot.dto.response.ChatConversationDetailResponse;
import com.mkwang.backend.modules.chatbot.dto.response.ChatConversationResponse;
import com.mkwang.backend.modules.chatbot.dto.response.ChatReplyResponse;
import com.mkwang.backend.modules.chatbot.dto.response.ChatSuggestionsResponse;
import com.mkwang.backend.modules.user.entity.User;

/** "Trợ lý IFMS": one assistant that routes between documentation (RAG) and read-only data tools. */
public interface ChatAssistantService {

    ChatReplyResponse sendMessage(ChatMessageRequest request, User currentUser);

    PageResponse<ChatConversationResponse> getConversations(User currentUser, int page, int size);

    ChatConversationDetailResponse getConversation(Long conversationId, User currentUser);

    void deleteConversation(Long conversationId, User currentUser);

    ChatSuggestionsResponse getSuggestions(User currentUser);
}
