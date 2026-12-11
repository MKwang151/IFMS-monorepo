package com.mkwang.backend.modules.request.dto.response;

import lombok.Builder;
import lombok.Getter;

@Getter
@Builder
public class TeamLeaderRequestSummaryResponse {
    private long totalPendingManagerApproval;
    private long totalRequests;
    private long pendingApproval;
    private long totalVerified;
    private long totalReversed;
    private long totalApproved;
    private long totalRejected;
    private long totalPaid;
    private long totalCancelled;
}

