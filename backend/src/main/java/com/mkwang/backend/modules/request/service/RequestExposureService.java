package com.mkwang.backend.modules.request.service;
import com.mkwang.backend.modules.request.dto.response.BudgetExposureResponse;
import com.mkwang.backend.modules.request.repository.*;
import com.mkwang.backend.modules.request.entity.*;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.math.BigDecimal;
import java.util.*;
@Service @RequiredArgsConstructor
public class RequestExposureService {
    private final RequestRepository requests;private final AdvanceBalanceRepository advances;
    @Transactional(readOnly=true)
    public List<BudgetExposureResponse> get(Long projectId) {
        return get(projectId, null);
    }

    @Transactional(readOnly = true)
    public List<BudgetExposureResponse> get(Long projectId, Long excludedRequestId) {
        var result = new ArrayList<BudgetExposureResponse>();
        for(var request:requests.findByProject_IdAndStatusIn(projectId,List.of(RequestStatus.APPROVED_BY_TEAM_LEADER))) {
            if (Objects.equals(request.getId(), excludedRequestId) || request.getReservedAmount() == null) continue;
            result.add(new BudgetExposureResponse(request.getPhase() == null ? null : request.getPhase().getId(),
                    request.getCategory() == null ? null : request.getCategory().getId(),
                    request.getReservedAmount(), BigDecimal.ZERO));
        }
        for(var balance:advances.findByAdvanceRequest_Project_IdAndStatusNot(projectId,AdvanceBalanceStatus.SETTLED)) {
            var request=balance.getAdvanceRequest();
            result.add(new BudgetExposureResponse(request.getPhase() == null ? null : request.getPhase().getId(),
                    request.getCategory() == null ? null : request.getCategory().getId(),
                    BigDecimal.ZERO, balance.getRemainingAmount()));
        }
        return result;
    }
}
