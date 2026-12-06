package com.mkwang.backend.modules.request.dto.response;

/** Giới hạn đính kèm đang có hiệu lực (SystemConfig, fallback yml) để FE kiểm tra trước khi tải lên. */
public record AttachmentLimitsResponse(int maxCount, int maxSizeMb) {
}
