package com.mkwang.backend.modules.request.service;
import com.mkwang.backend.common.exception.*;
import com.mkwang.backend.modules.request.entity.*;
import com.mkwang.backend.modules.request.repository.*;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.math.BigDecimal;
import java.util.List;
@Service @RequiredArgsConstructor
public class RequestHistoricalEvidenceService {
    private final RequestRepository requests;private final AdvanceBalanceRepository advances;
    private final com.mkwang.backend.modules.user.service.UserService users;
    private final com.mkwang.backend.modules.project.service.ProjectQueryService projects;
    private final com.mkwang.backend.modules.request.mapper.RequestAccountingMapper mapper;
    @Transactional(noRollbackFor = BaseException.class)
    public Request require(Long id,boolean lock) {
        var request=(lock?requests.findByIdForUpdate(id):requests.findById(id)).orElseThrow(()->new ResourceNotFoundException("Request not found"));
        if(request.getStatus()!=RequestStatus.PAID&&request.getStatus()!=RequestStatus.ACCOUNTANT_VERIFIED) throw new BadRequestException("Nguồn chưa hoàn tất nghiệp vụ được ghi sổ");
        if(request.getApprovedAmount()==null||request.getApprovedAmount().signum()<=0) throw new BadRequestException("Thiếu số tiền phê duyệt");
        if(requests.findHistoriesByRequestId(id).stream().noneMatch(h->h.getAction()==RequestAction.APPROVE&&h.getActor()!=null)) throw new BadRequestException("Thiếu dấu vết phê duyệt có người chịu trách nhiệm");
        return request;
    }
    @Transactional
    public AdvanceBalance lockAdvance(Long id) {
        var observed=advance(id);users.lockFinancialScope(observed.getUser().getId());
        projects.lockFinancialProject(observed.getAdvanceRequest().getProject().getId());
        return advances.findByIdForUpdate(id).orElseThrow(()->new BadRequestException("Không có tạm ứng nguồn"));
    }
    @Transactional(readOnly=true)
    public java.util.List<com.mkwang.backend.modules.request.dto.response.RequestAccountingContextResponse> historicalRequests(String search,int max) {
        var spec=com.mkwang.backend.modules.request.repository.RequestSpecification.filterHistorical(search);
        var page=requests.findAll(spec,org.springframework.data.domain.PageRequest.of(0,max+1,org.springframework.data.domain.Sort.by("id").descending()));
        if(page.getTotalElements()>max)throw new BadRequestException("Có quá nhiều yêu cầu trùng mã tìm kiếm; nhập mã cụ thể hơn");
        return page.stream()
            .filter(r->r.getStatus()==RequestStatus.PAID || r.getStatus()==RequestStatus.ACCOUNTANT_VERIFIED)
            .map(mapper::toContext).toList();
    }
    @Transactional(readOnly=true)
    public java.util.List<com.mkwang.backend.modules.request.dto.response.VerifiedCostSourceResponse> verifiedCosts(Long projectId) {
        var spec=com.mkwang.backend.modules.request.repository.RequestSpecification.filterVerifiedCosts(projectId);
        return requests.findAll(spec).stream().map(r->new com.mkwang.backend.modules.request.dto.response.VerifiedCostSourceResponse(
            r.getId(),projectId,r.getPhase()==null?null:r.getPhase().getId(),r.getCategory()==null?null:r.getCategory().getId(),
            r.getType().name(),r.getStatus().name(),r.getApprovedAmount())).toList();
    }
    @Transactional(readOnly=true)
    public java.time.LocalDate expenseEventDate(Long requestId, boolean paid) {
        if (paid) return requests.findById(requestId).map(Request::getPaidAt).map(java.time.LocalDateTime::toLocalDate).orElse(null);
        return requests.findHistoriesByRequestId(requestId).stream()
                .filter(history -> history.getAction() == RequestAction.VERIFY)
                .map(RequestHistory::getCreatedAt).filter(java.util.Objects::nonNull)
                .map(java.time.LocalDateTime::toLocalDate).min(java.time.LocalDate::compareTo).orElse(null);
    }
    @Transactional(readOnly=true)
    public com.mkwang.backend.common.dto.PageResponse<com.mkwang.backend.modules.request.dto.response.HistoricalAdvanceResponse>
            employeeAdvances(Long employee, String search, int page, int size) {
        var pageable = org.springframework.data.domain.PageRequest.of(Math.max(1,page)-1, Math.max(1,Math.min(size,100)),
                org.springframework.data.domain.Sort.by("id"));
        var filters = com.mkwang.backend.modules.request.repository.AdvanceBalanceSpecification.employeeHistory(employee, search);
        var results = advances.findAll(filters,pageable);
        return com.mkwang.backend.common.dto.PageResponse.<com.mkwang.backend.modules.request.dto.response.HistoricalAdvanceResponse>builder()
                .items(results.stream().map(mapper::toHistoricalAdvance).toList())
                .total(results.getTotalElements()).page(results.getNumber()+1).size(results.getSize())
                .totalPages(results.getTotalPages()).build();
    }
    @Transactional(readOnly=true, noRollbackFor = BaseException.class)
    public AdvanceBalance advance(Long id){return advances.findById(id).orElseThrow(()->new BadRequestException("Không có tạm ứng nguồn"));}
    @Transactional(readOnly=true, noRollbackFor = BaseException.class)
    public AdvanceBalance advanceForRequest(Long id){return advances.findByAdvanceRequest_Id(id).orElseThrow(()->new BadRequestException("Thiếu dư tạm ứng gốc"));}
    @Transactional
    public void classifyPayroll(Long id,Long employee,BigDecimal amount) {
        var balance=advances.findByIdForUpdate(id).orElseThrow(()->new BadRequestException("Thiếu tạm ứng nguồn"));
        if(!employee.equals(balance.getUser().getId()))throw new BadRequestException("Tạm ứng khác nhân viên");
        balance.classifyLegacyPayroll(amount);
    }
}
