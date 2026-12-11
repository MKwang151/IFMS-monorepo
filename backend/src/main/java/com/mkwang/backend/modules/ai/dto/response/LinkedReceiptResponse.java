package com.mkwang.backend.modules.ai.dto.response;

import java.math.BigDecimal;
import java.util.List;

public record LinkedReceiptResponse(Long fileId, String invoiceNumber, BigDecimal totalAmount,
                                    String currency, List<String> warnings) {}
