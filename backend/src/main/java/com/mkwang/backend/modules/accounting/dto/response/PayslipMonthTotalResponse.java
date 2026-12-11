package com.mkwang.backend.modules.accounting.dto.response;

import java.math.BigDecimal;

public record PayslipMonthTotalResponse(int year, int month, BigDecimal effectiveNet) {}
