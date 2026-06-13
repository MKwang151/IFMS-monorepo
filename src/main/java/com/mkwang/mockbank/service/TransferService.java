package com.mkwang.mockbank.service;

import com.mkwang.mockbank.config.MockBankProperties;
import com.mkwang.mockbank.dto.*;
import com.mkwang.mockbank.entity.BankTransaction;
import com.mkwang.mockbank.entity.BankTxnStatus;
import com.mkwang.mockbank.entity.CorporateAccount;
import com.mkwang.mockbank.exception.BankException;
import com.mkwang.mockbank.exception.DuplicateReferenceException;
import com.mkwang.mockbank.repository.BankTransactionRepository;
import com.mkwang.mockbank.repository.CorporateAccountRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.concurrent.atomic.AtomicLong;

@Service
@RequiredArgsConstructor
@Slf4j
public class TransferService {

    private final CorporateAccountRepository accountRepo;
    private final BankTransactionRepository txnRepo;
    private final MockBankProperties props;

    private final AtomicLong seq = new AtomicLong(0);

    @Transactional
    public BankApiResponse<TransferResponse> transfer(TransferRequest req) {
        log.info("Processing transfer: ref={}, amount={}, credit={}",
                req.referenceNumber(), req.amount(), req.creditAccount());

        // 1. Idempotency check
        txnRepo.findByReferenceNumber(req.referenceNumber())
                .ifPresent(existing -> {
                    throw new DuplicateReferenceException(existing);
                });

        // 2. Validate debitAccount là tài khoản công ty
        CorporateAccount account = accountRepo
                .findById(req.debitAccount())
                .orElseThrow(() -> new BankException("14", "Tai khoan nguon khong ton tai"));

        // 3. Simulate result based on env var
        boolean success = switch (props.getTransferResult().toUpperCase()) {
            case "FAILED" -> false;
            case "RANDOM" -> Math.random() < 0.8;  // 80% success
            default -> true;                        // SUCCESS (default)
        };

        String transactionId = generateTransactionId();
        LocalDateTime now = LocalDateTime.now();

        if (success) {
            // Check real balance (regardless of simulation mode)
            if (account.getBalance().compareTo(req.amount()) < 0) {
                // Override: thực tế insufficient funds
                BankTransaction txn = buildTransaction(req, transactionId, BankTxnStatus.FAILED,
                        "51", "Tai khoan nguon khong du so du", now);
                txnRepo.save(txn);
                log.warn("Transfer FAILED (insufficient funds): ref={}", req.referenceNumber());
                return BankApiResponse.error("51", "Tai khoan nguon khong du so du");
            }

            // Deduct balance from corporate account
            account.setBalance(account.getBalance().subtract(req.amount()));
            accountRepo.save(account);

            BankTransaction txn = buildTransaction(req, transactionId, BankTxnStatus.SUCCESS,
                    "00", "Giao dich thanh cong", now);
            txnRepo.save(txn);

            log.info("Transfer SUCCESS: ref={}, txnId={}, remaining={}",
                    req.referenceNumber(), transactionId, account.getBalance());

            TransferResponse data = new TransferResponse(
                    transactionId,
                    req.referenceNumber(),
                    req.debitAccount(),
                    req.creditAccount(),
                    req.amount(),
                    req.currency(),
                    account.getBalance(),
                    now
            );

            return BankApiResponse.success("Giao dich thanh cong", data);

        } else {
            String failCode = props.getFailureCode() != null ? props.getFailureCode() : "96";
            String failMsg = resolveFailureMessage(failCode);

            BankTransaction txn = buildTransaction(req, transactionId, BankTxnStatus.FAILED,
                    failCode, failMsg, now);
            txnRepo.save(txn);

            log.warn("Transfer FAILED (simulated): ref={}, code={}, msg={}",
                    req.referenceNumber(), failCode, failMsg);

            return BankApiResponse.error(failCode, failMsg);
        }
    }

    @Transactional(readOnly = true)
    public BankApiResponse<TransactionLookupResponse> getTransaction(String referenceNumber) {
        return txnRepo.findByReferenceNumber(referenceNumber)
                .map(txn -> {
                    TransactionLookupResponse data = new TransactionLookupResponse(
                            txn.getTransactionId(),
                            txn.getReferenceNumber(),
                            txn.getStatus().name(),
                            txn.getAmount(),
                            txn.getDebitAccount(),
                            txn.getCreditAccount(),
                            txn.getTransactionTime()
                    );
                    return BankApiResponse.success("Thanh cong", data);
                })
                .orElseGet(() -> BankApiResponse.error("14", "Khong tim thay giao dich"));
    }

    @Transactional(readOnly = true)
    public BankApiResponse<BalanceResponse> getBalance() {
        CorporateAccount account = accountRepo.findById(props.getCorporateAccountNumber())
                .orElseThrow(() -> new BankException("14", "Tai khoan khong ton tai"));

        BalanceResponse data = new BalanceResponse(
                account.getAccountNumber(),
                account.getAccountHolderName(),
                account.getBalance(),
                account.getCurrency(),
                LocalDateTime.now()
        );

        return BankApiResponse.success("Thanh cong", data);
    }

    // --- Helper methods ---

    private String generateTransactionId() {
        return "VCB" + LocalDateTime.now().format(DateTimeFormatter.ofPattern("yyyyMMddHHmmss"))
                + String.format("%06d", seq.incrementAndGet());
    }

    private BankTransaction buildTransaction(TransferRequest req, String transactionId,
                                              BankTxnStatus status, String responseCode,
                                              String responseMessage, LocalDateTime time) {
        return BankTransaction.builder()
                .transactionId(transactionId)
                .referenceNumber(req.referenceNumber())
                .debitAccount(req.debitAccount())
                .creditAccount(req.creditAccount())
                .creditAccountName(req.creditAccountName())
                .creditBankCode(req.creditBankCode())
                .amount(req.amount())
                .currency(req.currency())
                .status(status)
                .responseCode(responseCode)
                .responseMessage(responseMessage)
                .description(req.description())
                .transactionTime(time)
                .build();
    }

    private String resolveFailureMessage(String code) {
        return switch (code) {
            case "51" -> "Tai khoan nguon khong du so du";
            case "14" -> "So tai khoan khong hop le";
            default -> "Loi he thong ngan hang";
        };
    }
}
