package com.mkwang.backend.modules.chatbot.controller;

import com.mkwang.backend.common.dto.ApiResponse;
import com.mkwang.backend.modules.chatbot.dto.response.ChatbotReindexResponse;
import com.mkwang.backend.modules.chatbot.service.ChatbotIngestService;
import com.mkwang.backend.modules.chatbot.service.ChatbotQueryService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/admin/chatbot")
@RequiredArgsConstructor
@Tag(name = "Admin - Chatbot", description = "Tái tạo (re-index) kho tri thức của trợ lý ảo")
@SecurityRequirement(name = "bearerAuth")
public class AdminChatbotController {

    private final ChatbotIngestService chatbotIngestService;
    private final ChatbotQueryService chatbotQueryService;

    @PostMapping("/reindex")
    @Operation(
        summary = "Tái tạo kho tri thức trợ lý ảo",
        description = "Đọc lại toàn bộ tài liệu nội bộ, chia nhỏ và tạo embedding mới, " +
                      "dùng khi tài liệu nguồn đã thay đổi."
    )
    public ResponseEntity<ApiResponse<ChatbotReindexResponse>> reindex() {
        int count = chatbotIngestService.reindex();
        chatbotQueryService.invalidateCache();
        return ResponseEntity.ok(ApiResponse.success(new ChatbotReindexResponse(count)));
    }
}
