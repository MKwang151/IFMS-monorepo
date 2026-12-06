package com.mkwang.backend.modules.ai.dto.response;

import lombok.Builder;
import lombok.Getter;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

/**
 * What IFMS AI read from one receipt attached to a request, plus the anomaly warnings stored for it.
 * Shown to approvers and accountants on the request detail / disbursement screens.
 */
@Getter
@Builder
public class ReceiptCheckResponse {
    private Long extractionId;
    private Long fileId;
    private String fileName;
    private BigDecimal totalAmount;
    private BigDecimal vatAmount;
    private LocalDate invoiceDate;
    private String vendorName;
    private String vendorTaxCode;
    private String invoiceNumber;
    private List<String> warnings;
}
