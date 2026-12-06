package com.mkwang.mockbank;

import com.mkwang.mockbank.config.MockBankProperties;
import com.mkwang.mockbank.entity.CorporateAccount;
import com.mkwang.mockbank.repository.CorporateAccountRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.CommandLineRunner;
import org.springframework.stereotype.Component;

import java.time.LocalDateTime;

@Component
@RequiredArgsConstructor
@Slf4j
public class DataSeeder implements CommandLineRunner {

    private final CorporateAccountRepository repo;
    private final MockBankProperties props;

    @Override
    public void run(String... args) {
        if (repo.count() == 0) {
            CorporateAccount account = CorporateAccount.builder()
                    .accountNumber(props.getCorporateAccountNumber())
                    .accountHolderName(props.getCorporateAccountName())
                    .bankCode("VCB")
                    .bankName("Vietcombank")
                    .balance(props.getCorporateInitialBalance())
                    .currency("VND")
                    .openedAt(LocalDateTime.now())
                    .build();

            repo.save(account);
            log.info("=== MockBank DataSeeder ===");
            log.info("Corporate account seeded: {}", account.getAccountNumber());
            log.info("Account holder: {}", account.getAccountHolderName());
            log.info("Initial balance: {} {}", account.getBalance(), account.getCurrency());
            log.info("==========================");
        } else {
            log.info("Corporate account already exists, skipping seed.");
        }
    }
}
