package com.mkwang.backend.modules.chatbot.controller;

import com.mkwang.backend.common.dto.ApiResponse;
import com.mkwang.backend.common.dto.PageResponse;
import com.mkwang.backend.modules.auth.security.UserDetailsAdapter;
import com.mkwang.backend.modules.chatbot.dto.request.ChatMessageRequest;
import com.mkwang.backend.modules.chatbot.dto.response.ChatConversationDetailResponse;
import com.mkwang.backend.modules.chatbot.dto.response.ChatConversationResponse;
import com.mkwang.backend.modules.chatbot.dto.response.ChatReplyResponse;
import com.mkwang.backend.modules.chatbot.dto.response.ChatSuggestionsResponse;
import com.mkwang.backend.modules.chatbot.service.ChatAssistantService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/chatbot")
@RequiredArgsConstructor
@Tag(name = "Trợ lý IFMS", description = "Trợ lý hỏi đáp quy trình (tài liệu nội bộ) và tra cứu dữ liệu của chính người dùng")
@SecurityRequirement(name = "bearerAuth")
public class ChatbotController {

    private final ChatAssistantService chatAssistantService;

    @PostMapping("/messages")
    @Operation(summary = "Gửi tin nhắn cho Trợ lý IFMS",
            description = "conversationId = null để bắt đầu hội thoại mới. Trợ lý chỉ đọc dữ liệu và đề xuất thẻ hành động; "
                    + "mọi thao tác thật do người dùng xác nhận trên thẻ, gọi endpoint nghiệp vụ tương ứng.")
    public ResponseEntity<ApiResponse<ChatReplyResponse>> sendMessage(
            @Valid @RequestBody ChatMessageRequest request,
            @AuthenticationPrincipal UserDetailsAdapter principal) {
        return ResponseEntity.ok(ApiResponse.success(chatAssistantService.sendMessage(request, principal.getUser())));
    }

    @GetMapping("/conversations")
    @Operation(summary = "Danh sách hội thoại của tôi (mới nhất trước)")
    public ResponseEntity<ApiResponse<PageResponse<ChatConversationResponse>>> getConversations(
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int size,
            @AuthenticationPrincipal UserDetailsAdapter principal) {
        return ResponseEntity.ok(ApiResponse.success(chatAssistantService.getConversations(principal.getUser(), page, size)));
    }

    @GetMapping("/conversations/{id}")
    @Operation(summary = "Chi tiết một hội thoại (toàn bộ tin nhắn)")
    public ResponseEntity<ApiResponse<ChatConversationDetailResponse>> getConversation(
            @PathVariable Long id,
            @AuthenticationPrincipal UserDetailsAdapter principal) {
        return ResponseEntity.ok(ApiResponse.success(chatAssistantService.getConversation(id, principal.getUser())));
    }

    @DeleteMapping("/conversations/{id}")
    @Operation(summary = "Xóa một hội thoại")
    public ResponseEntity<ApiResponse<Void>> deleteConversation(
            @PathVariable Long id,
            @AuthenticationPrincipal UserDetailsAdapter principal) {
        chatAssistantService.deleteConversation(id, principal.getUser());
        return ResponseEntity.ok(ApiResponse.success(null));
    }

    @GetMapping("/suggestions")
    @Operation(summary = "Câu hỏi gợi ý theo vai trò + lượt hỏi còn lại hôm nay")
    public ResponseEntity<ApiResponse<ChatSuggestionsResponse>> getSuggestions(
            @AuthenticationPrincipal UserDetailsAdapter principal) {
        return ResponseEntity.ok(ApiResponse.success(chatAssistantService.getSuggestions(principal.getUser())));
    }
}
