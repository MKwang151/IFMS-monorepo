package com.mkwang.mockbank.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;

public record TransferResponse(
        String transactionId,
        String referenceNumber,
        String debitAccount,
        String creditAccount,
        BigDecimal amount,
        String currency,
        BigDecimal remainingBalance,
        LocalDateTime transactionTime
) {
}
