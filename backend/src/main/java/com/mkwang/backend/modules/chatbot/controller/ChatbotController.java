package com.mkwang.backend.modules.chatbot.controller;

import com.mkwang.backend.common.dto.ApiResponse;
import com.mkwang.backend.modules.auth.security.UserDetailsAdapter;
import com.mkwang.backend.modules.chatbot.dto.request.ChatTurnRequest;
import com.mkwang.backend.modules.chatbot.dto.request.ChatbotAskRequest;
import com.mkwang.backend.modules.chatbot.dto.response.ChatbotAskResponse;
import com.mkwang.backend.modules.chatbot.service.ChatbotQueryService;
import com.mkwang.backend.modules.chatbot.service.chat.ChatTurn;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/chatbot")
@RequiredArgsConstructor
@Tag(name = "Chatbot", description = "Trợ lý ảo hỏi đáp về hệ thống (RAG trên tài liệu nội bộ)")
@SecurityRequirement(name = "bearerAuth")
public class ChatbotController {

    private final ChatbotQueryService chatbotQueryService;

    @PostMapping("/ask")
    @Operation(
        summary = "Hỏi trợ lý ảo",
        description = "Trả lời câu hỏi về cách dùng hệ thống dựa trên tài liệu nội bộ (RAG). " +
                      "Không truy cập dữ liệu tài chính thực tế của người dùng."
    )
    public ResponseEntity<ApiResponse<ChatbotAskResponse>> ask(
            @Valid @RequestBody ChatbotAskRequest request,
            @AuthenticationPrincipal UserDetailsAdapter principal) {
        List<ChatTurn> history = request.getHistory() == null ? List.of() : request.getHistory().stream()
                .map(t -> new ChatTurn(
                        t.getRole() == ChatTurnRequest.Role.ASSISTANT ? ChatTurn.Role.ASSISTANT : ChatTurn.Role.USER,
                        t.getText()))
                .toList();
        return ResponseEntity.ok(ApiResponse.success(
                chatbotQueryService.ask(principal.getUser().getId(), request.getMessage(), history)
        ));
    }
}
