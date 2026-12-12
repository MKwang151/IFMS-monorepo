package com.mkwang.backend.modules.request.dto.response;

import java.math.BigDecimal;

public record CfoPendingDepartmentResponse(
        Long departmentId,
        String departmentName,
        String departmentCode,
        Long requestCount,
        BigDecimal requestedAmount) {
}
