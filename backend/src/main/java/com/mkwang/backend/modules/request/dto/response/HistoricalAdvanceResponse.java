package com.mkwang.backend.modules.request.dto.response;

import java.math.BigDecimal;

public record HistoricalAdvanceResponse(Long id, String code, String employee, BigDecimal remaining, BigDecimal legacy) {}
