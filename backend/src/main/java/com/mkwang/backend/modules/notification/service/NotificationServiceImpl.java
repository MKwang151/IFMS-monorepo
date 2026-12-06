package com.mkwang.backend.modules.notification.service;

import com.mkwang.backend.common.exception.ForbiddenException;

import com.mkwang.backend.common.exception.BadRequestException;
import com.mkwang.backend.common.exception.ResourceNotFoundException;
import com.mkwang.backend.modules.notification.dto.response.NotificationResponse;
import com.mkwang.backend.common.dto.PageResponse;
import com.mkwang.backend.modules.config.service.SystemConfigService;
import com.mkwang.backend.modules.notification.repository.NotificationSpecification;
import com.mkwang.backend.modules.notification.entity.Notification;
import com.mkwang.backend.modules.notification.entity.NotificationType;
import com.mkwang.backend.modules.notification.mapper.NotificationMapper;
import com.mkwang.backend.modules.notification.publisher.NotificationEvent;
import com.mkwang.backend.modules.notification.publisher.NotificationPublisher;
import com.mkwang.backend.modules.notification.repository.NotificationRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.Locale;

@Service
@RequiredArgsConstructor
public class NotificationServiceImpl implements NotificationService {

    private final NotificationRepository notificationRepository;
    private final NotificationPublisher  notificationPublisher;
    private final NotificationMapper     notificationMapper;
    private final SystemConfigService    systemConfigService;

    @Value("${app.notification.retain-days:90}")
    private int defaultRetainDays;

    @Value("${app.notification.max-page-size:100}")
    private int maxPageSize;

    // ── Internal publish (gọi bởi các service khác) ─────────────

    @Override
    public void notify(Long userId, String userEmail, NotificationType type,
                       String title, String message, Long refId, String refType) {
        notificationPublisher.publish(
                new NotificationEvent(userId, userEmail, type.name(), title, message, refId, refType)
        );
    }

    // ── REST ─────────────────────────────────────────────────────

    @Override
    @Transactional(readOnly = true)
    @PreAuthorize("hasAuthority('NOTIFICATION_VIEW')")
    public PageResponse<NotificationResponse> getNotifications(Long userId, Boolean isRead, String type, int page, int size) {
        int safePage = Math.max(page, 1);
        int safeSize = Math.min(Math.max(size, 1), maxPageSize);
        Pageable pageable = PageRequest.of(safePage - 1, safeSize, Sort.by(Sort.Direction.DESC, "createdAt", "id"));

        Specification<Notification> spec = NotificationSpecification.filter(userId, isRead, parseType(type));
        Page<NotificationResponse> result = notificationRepository.findAll(spec, pageable).map(notificationMapper::toDto);

        return PageResponse.<NotificationResponse>builder()
                .items(result.getContent())
                .total(result.getTotalElements())
                .page(safePage)
                .size(safeSize)
                .totalPages(result.getTotalPages())
                .build();
    }

    private NotificationType parseType(String type) {
        if (type == null || type.isBlank()) {
            return null;
        }
        try {
            return NotificationType.valueOf(type.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException ex) {
            throw new BadRequestException("Invalid notification type: " + type);
        }
    }

    @Override
    @Transactional(readOnly = true)
    @PreAuthorize("hasAuthority('NOTIFICATION_VIEW')")
    public long getUnreadCount(Long userId) {
        return notificationRepository.countByUserIdAndIsReadFalse(userId);
    }

    @Override
    @Transactional
    @PreAuthorize("hasAuthority('NOTIFICATION_VIEW')")
    public NotificationResponse markAsRead(Long notificationId, Long userId) {
        Notification notification = notificationRepository.findById(notificationId)
                .orElseThrow(() -> new ResourceNotFoundException("Notification", "id", notificationId));

        if (!notification.getUser().getId().equals(userId)) {
            throw new ForbiddenException("Cannot mark another user's notification as read");
        }

        notification.markAsRead();
        return notificationMapper.toDto(notificationRepository.save(notification));
    }

    @Override
    @Transactional
    @PreAuthorize("hasAuthority('NOTIFICATION_VIEW')")
    public void markAllAsRead(Long userId) {
        notificationRepository.markAllAsReadByUserId(userId);
    }

    @Override
    @Transactional
    public int deleteReadNotifications() {
        // NOTIFICATION_RETAIN_DAYS (SystemConfig, admin-editable) wins; application.yml only supplies the fallback.
        int retainDays = Math.max(systemConfigService.getAsInt("NOTIFICATION_RETAIN_DAYS", defaultRetainDays), 0);
        LocalDateTime before = LocalDateTime.now().minusDays(retainDays);
        return notificationRepository.deleteReadCreatedBefore(before);
    }
}
