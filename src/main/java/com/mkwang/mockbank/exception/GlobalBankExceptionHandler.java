package com.mkwang.mockbank.exception;

import com.mkwang.mockbank.dto.BankApiResponse;
import com.mkwang.mockbank.entity.BankTransaction;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

import java.util.Map;
import java.util.stream.Collectors;

@Slf4j
@RestControllerAdvice
public class GlobalBankExceptionHandler {

    @ExceptionHandler(DuplicateReferenceException.class)
    public ResponseEntity<BankApiResponse<Map<String, Object>>> handleDuplicate(DuplicateReferenceException ex) {
        BankTransaction txn = ex.getExistingTransaction();
        log.warn("Duplicate reference detected: {}", txn.getReferenceNumber());

        Map<String, Object> data = Map.of(
                "transactionId", txn.getTransactionId(),
                "referenceNumber", txn.getReferenceNumber(),
                "status", txn.getStatus().name(),
                "processedAt", txn.getTransactionTime().toString()
        );

        return ResponseEntity.status(HttpStatus.CONFLICT)
                .body(BankApiResponse.error("09", "Giao dich da duoc xu ly", data));
    }

    @ExceptionHandler(BankException.class)
    public ResponseEntity<BankApiResponse<Void>> handleBankException(BankException ex) {
        log.error("Bank processing error [{}]: {}", ex.getResponseCode(), ex.getMessage());
        return ResponseEntity.ok(BankApiResponse.error(ex.getResponseCode(), ex.getMessage()));
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<BankApiResponse<Map<String, String>>> handleValidation(MethodArgumentNotValidException ex) {
        Map<String, String> errors = ex.getBindingResult().getFieldErrors().stream()
                .collect(Collectors.toMap(
                        e -> e.getField(),
                        e -> e.getDefaultMessage() != null ? e.getDefaultMessage() : "Invalid",
                        (a, b) -> a
                ));

        return ResponseEntity.badRequest()
                .body(BankApiResponse.error("99", "Validation failed", errors));
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<BankApiResponse<Void>> handleGeneric(Exception ex) {
        log.error("Unexpected error", ex);
        return ResponseEntity.internalServerError()
                .body(BankApiResponse.error("96", "Loi he thong ngan hang: " + ex.getMessage()));
    }
}
