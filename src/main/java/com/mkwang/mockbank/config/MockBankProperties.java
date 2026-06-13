package com.mkwang.mockbank.config;

import lombok.Getter;
import lombok.Setter;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;

@Getter
@Setter
@Component
@ConfigurationProperties(prefix = "mockbank")
public class MockBankProperties {

    private String apiKey;
    private String corporateAccountNumber;
    private String corporateAccountName;
    private BigDecimal corporateInitialBalance;
    private String transferResult;   // SUCCESS | FAILED | RANDOM
    private String failureCode;      // 51 | 96 | 14
}
