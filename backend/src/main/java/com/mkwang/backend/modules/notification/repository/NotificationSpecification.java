package com.mkwang.backend.modules.notification.repository;

import com.mkwang.backend.modules.notification.entity.Notification;
import com.mkwang.backend.modules.notification.entity.NotificationType;
import org.springframework.data.jpa.domain.Specification;

/** Bộ lọc động cho danh sách thông báo của một user ({@code GET /notifications}). */
public class NotificationSpecification {

    private NotificationSpecification() {}

    public static Specification<Notification> belongsTo(Long userId) {
        return (root, query, cb) -> cb.equal(root.get("user").get("id"), userId);
    }

    public static Specification<Notification> hasReadState(Boolean isRead) {
        return (root, query, cb) -> cb.equal(root.get("isRead"), isRead);
    }

    public static Specification<Notification> hasType(NotificationType type) {
        return (root, query, cb) -> cb.equal(root.get("type"), type);
    }

    public static Specification<Notification> filter(Long userId, Boolean isRead, NotificationType type) {
        Specification<Notification> spec = Specification.where(belongsTo(userId));
        if (isRead != null) spec = spec.and(hasReadState(isRead));
        if (type != null) spec = spec.and(hasType(type));
        return spec;
    }
}
