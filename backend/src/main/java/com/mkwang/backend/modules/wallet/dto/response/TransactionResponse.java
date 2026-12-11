package com.mkwang.backend.modules.wallet.dto.response;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.mkwang.backend.modules.wallet.entity.ReferenceType;
import com.mkwang.backend.modules.wallet.entity.TransactionStatus;
import com.mkwang.backend.modules.wallet.entity.TransactionType;
import lombok.Builder;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Data
@Builder
public class TransactionResponse {

    private Long id;
    private String transactionCode;
    private BigDecimal amount;
    /** Signed change to the requesting user's balance on a personal wallet statement. */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    private BigDecimal walletImpact;
    private TransactionType type;
    private TransactionStatus status;
    private ReferenceType referenceType;
    private Long referenceId;
    private String description;
    private LocalDateTime createdAt;
}
