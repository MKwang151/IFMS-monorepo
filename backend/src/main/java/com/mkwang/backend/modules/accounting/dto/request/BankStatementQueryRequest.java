package com.mkwang.backend.modules.accounting.dto.request;

import com.mkwang.backend.common.exception.BadRequestException;
import java.time.LocalDate;

public record BankStatementQueryRequest(LocalDate from, LocalDate to, DateBasis dateBasis, LocalDate asOf, boolean pendingOnly) {
    public enum DateBasis { BOOKING, ORIGINAL }

    public BankStatementQueryRequest {
        if (dateBasis == null) dateBasis = DateBasis.BOOKING;
        if (from != null && to != null && from.isAfter(to))
            throw new BadRequestException("Ngày bắt đầu phải trước hoặc bằng ngày kết thúc");
    }

    public static DateBasis parseBasis(String value) {
        if (value == null || value.isBlank()) return DateBasis.BOOKING;
        try { return DateBasis.valueOf(value); }
        catch (IllegalArgumentException error) { throw new BadRequestException("Loại ngày sao kê không hợp lệ"); }
    }
}
