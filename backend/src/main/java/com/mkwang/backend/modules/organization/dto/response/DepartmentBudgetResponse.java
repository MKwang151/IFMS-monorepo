package com.mkwang.backend.modules.organization.dto.response;

import java.math.BigDecimal;

/** Budget snapshot of one department: quota received so far and what is still available. */
public record DepartmentBudgetResponse(Long id, String code, String name, BigDecimal totalProjectQuota,
                                       BigDecimal totalAvailableBalance) {
}
