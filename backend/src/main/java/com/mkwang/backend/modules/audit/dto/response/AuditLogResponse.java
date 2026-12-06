package com.mkwang.backend.modules.audit.dto.response;

import com.fasterxml.jackson.annotation.JsonRawValue;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.mkwang.backend.modules.audit.entity.AuditAction;
import com.mkwang.backend.modules.audit.entity.AuditLog;
import com.mkwang.backend.modules.audit.strategy.AuditExtractionStrategy;

import java.time.LocalDateTime;

public record AuditLogResponse(
        Long id,
        Long actorId,
        String actorName,
        AuditAction action,
        String entityName,
        String entityId,
        @JsonRawValue String oldValues,
        @JsonRawValue String newValues,
        LocalDateTime createdAt
) {
    public static AuditLogResponse from(AuditLog log) {
        return new AuditLogResponse(
                log.getId(),
                log.getActor() != null ? log.getActor().getId() : null,
                log.getActor() != null ? log.getActor().getFullName() : null,
                log.getAction(),
                log.getEntityName(),
                log.getEntityId(),
                stripHidden(log.getEntityName(), log.getOldValues()),
                stripHidden(log.getEntityName(), log.getNewValues()),
                log.getCreatedAt()
        );
    }

    private static final ObjectMapper JSON = new ObjectMapper();

    /** Bỏ trường kỹ thuật ẩn khỏi cả các dòng đã ghi trước khi có bộ lọc lúc ghi (audit_logs chỉ ghi thêm). */
    private static String stripHidden(String entityName, String values) {
        var hidden = AuditExtractionStrategy.HIDDEN_FIELDS.get(entityName);
        if (hidden == null || values == null || values.isBlank()) return values;
        try {
            var node = JSON.readTree(values);
            if (!(node instanceof ObjectNode obj)) return values;
            hidden.forEach(obj::remove);
            return JSON.writeValueAsString(obj);
        } catch (Exception e) {
            return null;
        }
    }
}
