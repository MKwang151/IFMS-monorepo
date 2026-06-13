package com.mkwang.mockbank.exception;

import lombok.Getter;

/**
 * Generic bank processing exception with a VCB-style response code.
 */
@Getter
public class BankException extends RuntimeException {

    private final String responseCode;

    public BankException(String responseCode, String message) {
        super(message);
        this.responseCode = responseCode;
    }
}
