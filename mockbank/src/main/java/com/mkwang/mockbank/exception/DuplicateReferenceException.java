package com.mkwang.mockbank.exception;

import com.mkwang.mockbank.entity.BankTransaction;
import lombok.Getter;

/**
 * Thrown when a transfer request has a referenceNumber that already exists.
 */
@Getter
public class DuplicateReferenceException extends RuntimeException {

    private final BankTransaction existingTransaction;

    public DuplicateReferenceException(BankTransaction existingTransaction) {
        super("Giao dich da duoc xu ly: " + existingTransaction.getReferenceNumber());
        this.existingTransaction = existingTransaction;
    }
}
