package com.mkwang.mockbank.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;

public record BalanceResponse(
        String accountNumber,
        String accountHolderName,
        BigDecimal balance,
        String currency,
        LocalDateTime asOf
) {
}
