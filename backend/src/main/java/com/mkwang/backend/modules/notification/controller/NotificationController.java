package com.mkwang.backend.modules.notification.controller;

import com.mkwang.backend.common.dto.ApiResponse;
import com.mkwang.backend.common.dto.PageResponse;
import com.mkwang.backend.modules.auth.security.UserDetailsAdapter;
import com.mkwang.backend.modules.notification.dto.response.NotificationResponse;
import com.mkwang.backend.modules.notification.service.NotificationService;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/notifications")
@RequiredArgsConstructor
public class NotificationController {

    private final NotificationService notificationService;
    /**
     * GET /notifications
     * Lấy danh sách notifications của user hiện tại (mới nhất trước), dạng PageResponse.
     * Số chưa đọc lấy qua GET /notifications/unread-count.
     */
    @GetMapping
    public ResponseEntity<ApiResponse<PageResponse<NotificationResponse>>> getNotifications(
            @AuthenticationPrincipal UserDetailsAdapter principal,
            @RequestParam(required = false) Boolean isRead,
            @RequestParam(required = false) String type,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(required = false) Integer size,
            @RequestParam(required = false) Integer limit) {
        // `limit` is the pre-PageResponse name of `size`, still accepted for older clients.
        int pageSize = size != null ? size : (limit != null ? limit : 20);
        return ResponseEntity.ok(ApiResponse.success(notificationService.getNotifications(
                principal.getUser().getId(), isRead, type, page, pageSize)));
    }

    /**
     * GET /notifications/unread-count
     * Số lượng notification chưa đọc — dùng cho badge icon trên UI.
     */
    @GetMapping("/unread-count")
    public ResponseEntity<ApiResponse<Long>> getUnreadCount(
            @AuthenticationPrincipal UserDetailsAdapter principal) {

        long count = notificationService.getUnreadCount(principal.getUser().getId());
        return ResponseEntity.ok(ApiResponse.success(count));
    }

    /**
     * PATCH /notifications/{id}/read
     * Đánh dấu 1 notification đã đọc. Chỉ owner mới được phép.
     */
    @PatchMapping("/{id}/read")
    public ResponseEntity<ApiResponse<NotificationResponse>> markAsRead(
            @PathVariable Long id,
            @AuthenticationPrincipal UserDetailsAdapter principal) {

        NotificationResponse dto = notificationService.markAsRead(id, principal.getUser().getId());
        return ResponseEntity.ok(ApiResponse.success(dto));
    }

    /**
     * PATCH /notifications/read-all
     * Đánh dấu tất cả notifications của user hiện tại là đã đọc.
     */
    @PatchMapping("/read-all")
    public ResponseEntity<ApiResponse<Void>> markAllAsRead(
            @AuthenticationPrincipal UserDetailsAdapter principal) {

        notificationService.markAllAsRead(principal.getUser().getId());
        return ResponseEntity.ok(ApiResponse.success(null));
    }
}
