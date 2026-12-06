package com.mkwang.mockbank.controller;

import com.mkwang.mockbank.dto.*;
import com.mkwang.mockbank.service.TransferService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/v1")
@RequiredArgsConstructor
@Slf4j
public class BankingController {

    private final TransferService transferService;

    /**
     * POST /v1/transfers — Chuyển khoản từ tài khoản doanh nghiệp ra ngoài.
     */
    @PostMapping("/transfers")
    public ResponseEntity<BankApiResponse<TransferResponse>> transfer(
            @Valid @RequestBody TransferRequest request) {
        log.info("Received transfer request: ref={}", request.referenceNumber());
        BankApiResponse<TransferResponse> response = transferService.transfer(request);

        if ("00".equals(response.responseCode())) {
            return ResponseEntity.ok(response);
        } else {
            return ResponseEntity.ok(response);
        }
    }

    /**
     * GET /v1/transactions/{referenceNumber} — Tra cứu giao dịch theo reference number.
     */
    @GetMapping("/transactions/{referenceNumber}")
    public ResponseEntity<BankApiResponse<TransactionLookupResponse>> getTransaction(
            @PathVariable String referenceNumber) {
        log.info("Lookup transaction: ref={}", referenceNumber);
        BankApiResponse<TransactionLookupResponse> response = transferService.getTransaction(referenceNumber);

        if ("14".equals(response.responseCode())) {
            return ResponseEntity.status(404).body(response);
        }
        return ResponseEntity.ok(response);
    }

    /**
     * GET /v1/account/balance — Số dư tài khoản công ty.
     */
    @GetMapping("/account/balance")
    public ResponseEntity<BankApiResponse<BalanceResponse>> getBalance() {
        log.info("Balance inquiry");
        return ResponseEntity.ok(transferService.getBalance());
    }
}
