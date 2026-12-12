package com.mkwang.backend.modules.request.dto.response;

import lombok.Builder;
import lombok.Getter;
import com.mkwang.backend.modules.ai.dto.response.LinkedReceiptResponse;

@Getter
@Builder
public class AttachmentResponse {
    private Long fileId;
    private String fileName;
    private String cloudinaryPublicId;
    private String url;
    private String fileType;
    private Long size;
    private boolean authenticatedPdfDownload;
    private LinkedReceiptResponse receiptScan;
}

