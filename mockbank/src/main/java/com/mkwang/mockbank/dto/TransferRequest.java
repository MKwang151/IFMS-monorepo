package com.mkwang.mockbank.dto;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

import java.math.BigDecimal;

public record TransferRequest(

        @NotBlank(message = "debitAccount is required")
        String debitAccount,

        @NotBlank(message = "creditAccount is required")
        String creditAccount,

        String creditAccountName,

        String creditBankCode,

        @NotNull(message = "amount is required")
        @DecimalMin(value = "1000", message = "Minimum transfer amount is 1,000 VND")
        BigDecimal amount,

        String currency,

        @NotBlank(message = "referenceNumber is required")
        String referenceNumber,

        String description
) {
    public TransferRequest {
        if (currency == null || currency.isBlank()) {
            currency = "VND";
        }
    }
}
