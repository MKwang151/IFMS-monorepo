package com.mkwang.backend.common.exception;

import org.springframework.http.HttpStatus;

/**
 * 400 — PIN giao dịch sai. Không dùng 401: FE coi 401 là hết phiên, refresh rồi gửi lại request,
 * làm tốn thêm một lần thử PIN.
 */
public class InvalidPinException extends BaseException {

    public InvalidPinException(String message) {
        super(message, HttpStatus.BAD_REQUEST, "INVALID_PIN");
    }
}
