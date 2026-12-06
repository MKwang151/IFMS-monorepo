package com.mkwang.backend.modules.auth.dto.request;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@AllArgsConstructor
@NoArgsConstructor
public class ForgotPasswordOtpData {


    private String email;

    /** BCrypt hash of the requested new password — never the plaintext. */
    private String newPasswordHash;
    /** Wrong OTP guesses so far; the entry is discarded once app.otp.max-attempts is reached. */
    private int failedAttempts;

    private String otp;
}
