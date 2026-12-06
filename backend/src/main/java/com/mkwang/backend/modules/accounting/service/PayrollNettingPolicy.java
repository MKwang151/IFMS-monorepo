package com.mkwang.backend.modules.accounting.service;

import com.mkwang.backend.modules.config.service.SystemConfigService;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.math.RoundingMode;

/**
 * Chính sách cấn trừ nợ tạm ứng qua lương (auto-netting).
 * <p>
 * Bật/tắt bằng SystemConfig {@code PAYROLL_ADVANCE_NETTING} (Admin sửa, cache Redis); {@code app.payroll.advance-netting}
 * chỉ là mặc định khi chưa có cấu hình. Khi tắt, khoản cấn trừ luôn bằng 0 — nhân viên nhận đủ lương, nợ tạm ứng giữ nguyên.
 * Khi bật, cấn trừ = min(nợ còn lại, 50% thu nhập trước cấn trừ).
 */
@Component
@RequiredArgsConstructor
public class PayrollNettingPolicy {

    private static final BigDecimal CAP_RATIO = new BigDecimal("0.5");

    private final SystemConfigService systemConfigService;

    @Value("${app.payroll.advance-netting:true}")
    private boolean defaultEnabled;

    public boolean isEnabled() {
        return systemConfigService.getAsBoolean("PAYROLL_ADVANCE_NETTING", defaultEnabled);
    }

    /** Trần cấn trừ: 50% thu nhập trước cấn trừ. */
    public BigDecimal cap(BigDecimal earnings) {
        return earnings.multiply(CAP_RATIO).setScale(2, RoundingMode.HALF_UP);
    }

    /** Khoản cấn trừ theo chính sách hiện hành (0 khi đang tắt). */
    public BigDecimal offset(BigDecimal outstandingDebt, BigDecimal earnings) {
        if (!isEnabled()) return BigDecimal.ZERO;
        return outstandingDebt.min(cap(earnings));
    }
}
