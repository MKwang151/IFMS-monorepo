package com.mkwang.mockbank.dto;

import java.time.LocalDateTime;

/**
 * DTO for transaction lookup response and duplicate reference response.
 */
public record TransactionLookupResponse(
        String transactionId,
        String referenceNumber,
        String status,
        java.math.BigDecimal amount,
        String debitAccount,
        String creditAccount,
        LocalDateTime transactionTime
) {
}
