package com.mkwang.mockbank.dto;

/**
 * VCB-style API response envelope.
 * All MockBank API responses are wrapped in this structure.
 */
public record BankApiResponse<T>(
        String responseCode,
        String responseMessage,
        T data
) {
    public static <T> BankApiResponse<T> success(String message, T data) {
        return new BankApiResponse<>("00", message, data);
    }

    public static <T> BankApiResponse<T> error(String code, String message) {
        return new BankApiResponse<>(code, message, null);
    }

    public static <T> BankApiResponse<T> error(String code, String message, T data) {
        return new BankApiResponse<>(code, message, data);
    }
}
