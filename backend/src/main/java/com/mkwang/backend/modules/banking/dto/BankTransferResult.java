package com.mkwang.backend.modules.banking.dto;

/**
 * Envelope response from MockBank — mirrors the VCB-style API format.
 *
 * <pre>
 * {
 *   "responseCode":    "00",              // "00" = success; "09" = duplicate; others = failed
 *   "responseMessage": "Giao dich thanh cong",
 *   "data": { ... }                       // null when failed
 * }
 * </pre>
 */
public record BankTransferResult(
    String responseCode,
    String responseMessage,
    BankTransferData data     // null on FAILED; populated on SUCCESS or DUPLICATE
) {
    /** Transfer successful — money has left the corporate account. */
    public boolean isSuccess() {
        return "00".equals(responseCode);
    }

    /**
     * Idempotency duplicate — same referenceNumber was already processed.
     * NOT automatically a success: the original transfer may have FAILED.
     * Use {@link #isDuplicateOfSuccess()} / {@link #isDuplicateOfFailure()}.
     */
    public boolean isDuplicate() {
        return "09".equals(responseCode);
    }

    /** Duplicate of a transfer that really moved money (original status SUCCESS). */
    public boolean isDuplicateOfSuccess() {
        return isDuplicate() && data != null && "SUCCESS".equalsIgnoreCase(data.status());
    }

    /** Duplicate of a transfer that the bank rejected (original status known and not SUCCESS). */
    public boolean isDuplicateOfFailure() {
        return isDuplicate() && data != null && data.status() != null && !"SUCCESS".equalsIgnoreCase(data.status());
    }

    /** Convenience: get the bank transaction ID from the data payload. */
    public String transactionId() {
        return data != null ? data.transactionId() : null;
    }
}
