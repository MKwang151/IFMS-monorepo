package com.mkwang.backend.modules.wallet.repository;

import com.mkwang.backend.modules.wallet.entity.DepositLog;
import com.mkwang.backend.modules.wallet.entity.DepositStatus;
import org.springframework.data.jpa.domain.Specification;

import java.time.LocalDateTime;

/** Bộ lọc động cho lịch sử nạp tiền của một user ({@code GET /deposits/my}). */
public class DepositLogSpecification {

    private DepositLogSpecification() {}

    public static Specification<DepositLog> belongsTo(Long userId) {
        return (root, query, cb) -> cb.equal(root.get("userId"), userId);
    }

    public static Specification<DepositLog> hasStatus(DepositStatus status) {
        return (root, query, cb) -> cb.equal(root.get("status"), status);
    }

    public static Specification<DepositLog> createdFrom(LocalDateTime from) {
        return (root, query, cb) -> cb.greaterThanOrEqualTo(root.get("createdAt"), from);
    }

    public static Specification<DepositLog> createdTo(LocalDateTime to) {
        return (root, query, cb) -> cb.lessThanOrEqualTo(root.get("createdAt"), to);
    }

    public static Specification<DepositLog> filter(Long userId, DepositStatus status, LocalDateTime from, LocalDateTime to) {
        Specification<DepositLog> spec = Specification.where(belongsTo(userId));
        if (status != null) spec = spec.and(hasStatus(status));
        if (from != null) spec = spec.and(createdFrom(from));
        if (to != null) spec = spec.and(createdTo(to));
        return spec;
    }
}
