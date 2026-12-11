package com.mkwang.backend.modules.project.dto.request;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;

import java.math.BigDecimal;
import java.util.List;

public record UpdateCategoryLimitsRequest(
        @NotNull Long phaseId,
        @NotEmpty List<@NotNull @Valid Limit> limits
) {
    public record Limit(@NotNull Long categoryId, @NotNull @DecimalMin("0.00") BigDecimal budgetLimit) {}
}
