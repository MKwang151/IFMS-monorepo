package com.mkwang.backend.modules.accounting.dto.response;

import java.math.BigDecimal;
import java.time.LocalDate;

public record BankStatementLineResponse(Long id, String bankAccount, String bankReference, LocalDate bookingDate,
        String direction, BigDecimal amount, String state, String description, Long transactionId, String matchingStatus,
        LocalDate originalBookingDate, LocalDate confirmationBookingDate, LocalDate filterDate,
        String originalState, String confirmationEvidence, String transactionCode, String matchingReason) {}
