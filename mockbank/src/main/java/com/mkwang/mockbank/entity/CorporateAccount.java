package com.mkwang.mockbank.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.*;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Entity
@Table(name = "corporate_account")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class CorporateAccount {

    @Id
    @Column(name = "account_number", length = 20)
    private String accountNumber;           // "9704366000000001" (format VCB fake)

    @Column(name = "account_holder_name", nullable = false, length = 100)
    private String accountHolderName;       // "CONG TY TNHH IFMS"

    @Column(name = "bank_code", nullable = false, length = 10)
    private String bankCode;                // "VCB"

    @Column(name = "bank_name", nullable = false, length = 100)
    private String bankName;                // "Vietcombank"

    @Column(name = "balance", precision = 19, scale = 2, nullable = false)
    private BigDecimal balance;

    @Column(name = "currency", nullable = false, length = 5)
    private String currency;                // "VND"

    @Column(name = "opened_at", nullable = false)
    private LocalDateTime openedAt;
}
