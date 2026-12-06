package com.mkwang.backend.common.exception;

import org.springframework.http.HttpStatus;

/**
 * 403 — người dùng đã đăng nhập nhưng không có quyền trên tài nguyên này (ownership / phạm vi).
 * Không dùng {@link UnauthorizedException} (401) cho trường hợp này: FE coi 401 là hết phiên,
 * sẽ refresh token và gửi lại request.
 */
public class ForbiddenException extends BaseException {

    public ForbiddenException(String message) {
        super(message, HttpStatus.FORBIDDEN, "FORBIDDEN");
    }
}
