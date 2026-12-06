package com.mkwang.backend.modules.ai.dto.response;

import lombok.Builder;
import lombok.Getter;

/** No provider/model field on purpose: the engine behind IFMS AI is never exposed to clients. */
@Getter
@Builder
public class AiStatusResponse {
    private boolean enabled;
    private int maxCallsPerDay;
    private int remainingToday;
}
