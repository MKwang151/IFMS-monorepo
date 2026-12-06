package com.mkwang.backend.modules.wallet.mapper;

import com.mkwang.backend.modules.wallet.dto.response.DepositLogResponse;
import com.mkwang.backend.modules.wallet.entity.DepositLog;
import org.springframework.stereotype.Component;

/** Mapper DepositLog → DepositLogResponse. */
@Component
public class DepositMapper {

    /** @param paymentUrl URL cổng thanh toán, chỉ có khi vừa tạo lệnh nạp (null với lịch sử). */
    public DepositLogResponse toResponse(DepositLog log, String paymentUrl) {
        return DepositLogResponse.builder()
                .id(log.getId())
                .depositCode(log.getDepositCode())
                .amount(log.getAmount())
                .status(log.getStatus())
                .paymentUrl(paymentUrl)
                .vnpTransactionNo(log.getVnpTransactionNo())
                .paidAt(log.getPaidAt())
                .createdAt(log.getCreatedAt())
                .build();
    }
}
