package com.mkwang.backend.modules.request.repository;

import com.mkwang.backend.modules.request.entity.AdvanceBalance;
import org.springframework.data.jpa.domain.Specification;
import java.util.Locale;

public final class AdvanceBalanceSpecification {
    private AdvanceBalanceSpecification() {}

    public static Specification<AdvanceBalance> employeeHistory(Long employeeId, String search) {
        Specification<AdvanceBalance> spec = (root, query, cb) -> cb.equal(root.get("user").get("id"), employeeId);
        if (search == null || search.isBlank()) return spec;
        String text = search.trim().toLowerCase(Locale.ROOT).replace("!", "!!").replace("%", "!%").replace("_", "!_");
        return spec.and((root, query, cb) -> cb.like(
                cb.lower(root.get("advanceRequest").get("requestCode")), "%" + text + "%", '!'));
    }
}
