package com.mkwang.backend.modules.request.service;

import com.mkwang.backend.common.dto.PageResponse;
import com.mkwang.backend.common.exception.AdvanceBalanceAlreadySettledException;
import com.mkwang.backend.common.exception.BadRequestException;
import com.mkwang.backend.common.exception.BaseException;
import com.mkwang.backend.common.exception.LockedException;
import com.mkwang.backend.common.exception.ResourceNotFoundException;
import com.mkwang.backend.common.exception.UnauthorizedException;
import com.mkwang.backend.common.utils.businesscodegenerator.BusinessCodeGenerator;
import com.mkwang.backend.common.utils.businesscodegenerator.BusinessCodeType;
import com.mkwang.backend.modules.ai.dto.request.ExtractionAttachmentLinkRequest;
import com.mkwang.backend.modules.ai.service.ReceiptExtractionService;
import com.mkwang.backend.modules.file.dto.request.FileStorageRequest;
import com.mkwang.backend.modules.file.entity.FileStorage;
import com.mkwang.backend.modules.file.service.FileStorageService;
import com.mkwang.backend.modules.notification.publisher.NotificationEvent;
import com.mkwang.backend.modules.notification.publisher.NotificationPublisher;
import com.mkwang.backend.modules.project.entity.ExpenseCategory;
import com.mkwang.backend.modules.project.entity.Project;
import com.mkwang.backend.modules.project.entity.ProjectMember;
import com.mkwang.backend.modules.project.entity.ProjectPhase;
import com.mkwang.backend.modules.project.entity.ProjectRole;
import com.mkwang.backend.modules.project.repository.ProjectMemberRepository;
import com.mkwang.backend.modules.project.service.CategoryBudgetService;
import com.mkwang.backend.modules.project.service.ProjectQueryService;
import com.mkwang.backend.modules.request.dto.request.AttachmentRequest;
import com.mkwang.backend.modules.request.dto.request.ApproveRequestRequest;
import com.mkwang.backend.modules.request.dto.request.CreateRequestRequest;
import com.mkwang.backend.modules.request.dto.request.DisburseRequest;
import com.mkwang.backend.modules.request.dto.request.RejectRequestRequest;
import com.mkwang.backend.modules.request.dto.request.UpdateRequestRequest;
import com.mkwang.backend.modules.request.dto.request.AdvanceReturnRequest;
import com.mkwang.backend.modules.request.dto.response.AccountantDisbursementDetailResponse;
import com.mkwang.backend.modules.request.dto.response.AccountantDisbursementSummaryResponse;
import com.mkwang.backend.modules.request.dto.response.DisbursementBudgetContextResponse;
import com.mkwang.backend.modules.request.dto.response.AccountantRejectResponse;
import com.mkwang.backend.modules.request.dto.response.CfoApprovalDetailResponse;
import com.mkwang.backend.modules.request.dto.response.CfoApprovalSummaryResponse;
import com.mkwang.backend.modules.request.dto.response.CfoApproveResponse;
import com.mkwang.backend.modules.request.dto.response.CfoPendingDepartmentResponse;
import com.mkwang.backend.modules.request.dto.response.CfoRejectResponse;
import com.mkwang.backend.modules.request.dto.response.DisburseResponse;
import com.mkwang.backend.modules.request.dto.response.AdvanceReturnResponse;
import com.mkwang.backend.modules.request.dto.response.AdvanceSettlementAllocationResponse;
import com.mkwang.backend.modules.request.dto.response.EmployeeRequestSummaryResponse;
import com.mkwang.backend.modules.request.dto.response.ManagerApprovalDetailResponse;
import com.mkwang.backend.modules.request.dto.response.ManagerApprovalSummaryResponse;
import com.mkwang.backend.modules.request.dto.response.ManagerApproveResponse;
import com.mkwang.backend.modules.request.dto.response.ManagerRejectResponse;
import com.mkwang.backend.modules.request.dto.response.ManagerRequestSummaryResponse;
import com.mkwang.backend.modules.request.dto.response.RequestDetailResponse;
import com.mkwang.backend.modules.request.dto.response.RequestAttachmentLimitsResponse;
import com.mkwang.backend.modules.config.service.SystemConfigService;
import com.mkwang.backend.modules.request.dto.response.RequestHistoryResponse;
import com.mkwang.backend.modules.request.dto.response.RequestSummaryResponse;
import com.mkwang.backend.modules.request.dto.response.TeamLeaderRequestSummaryResponse;
import com.mkwang.backend.modules.request.dto.response.TlApprovalDetailResponse;
import com.mkwang.backend.modules.request.dto.response.TlApprovalSummaryResponse;
import com.mkwang.backend.modules.request.dto.response.TlApproveResponse;
import com.mkwang.backend.modules.request.dto.response.TlRejectResponse;
import com.mkwang.backend.modules.request.entity.AdvanceBalance;
import com.mkwang.backend.modules.request.entity.Request;
import com.mkwang.backend.modules.request.entity.RequestAction;
import com.mkwang.backend.modules.request.entity.RequestHistory;
import com.mkwang.backend.modules.request.entity.RequestStatus;
import com.mkwang.backend.modules.request.entity.RequestType;
import com.mkwang.backend.modules.request.mapper.RequestMapper;
import com.mkwang.backend.modules.request.repository.AdvanceBalanceRepository;
import com.mkwang.backend.modules.request.repository.CfoApprovalGroupingRepository;
import com.mkwang.backend.modules.request.repository.RequestRepository;
import com.mkwang.backend.modules.request.repository.RequestSpecification;
import com.mkwang.backend.modules.accounting.service.AccountingJournalService;
import com.mkwang.backend.modules.profile.dto.request.VerifyMyPinRequest;
import com.mkwang.backend.modules.profile.dto.response.PinVerifyResponse;
import com.mkwang.backend.modules.profile.service.ProfileService;
import com.mkwang.backend.modules.user.entity.User;
import com.mkwang.backend.modules.user.service.UserService;
import com.mkwang.backend.modules.wallet.entity.ReferenceType;
import com.mkwang.backend.modules.wallet.entity.TransactionType;
import com.mkwang.backend.modules.wallet.entity.WalletOwnerType;
import com.mkwang.backend.modules.wallet.service.WalletService;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class RequestServiceImpl implements RequestService {
    @PersistenceContext
    private EntityManager entityManager;

    @Override
    @Transactional
    public void lockEmployeeFinancialScope(Long userId) { userService.lockFinancialScope(userId); }

    @Override
    @Transactional(noRollbackFor = BaseException.class)
    @PreAuthorize("hasAuthority('REQUEST_CREATE')")
    public void validateImportRequest(CreateRequestRequest req, Long actorId) {
        User requester = userService.getUserById(actorId);
        validateCreateRequest(req,requester);
        Request request = Request.builder().requester(requester).type(req.getType())
                .project(projectQueryService.getProjectEntityById(req.getProjectId()))
                .phase(projectQueryService.getPhaseEntityById(req.getPhaseId()))
                .category(projectQueryService.getCategoryEntityById(req.getCategoryId()))
                .advanceBalance(req.getAdvanceBalanceId() == null ? null : advanceBalanceRepository.getReferenceById(req.getAdvanceBalanceId())).build();
        request.setSubmittedAmount(req.getAmount());
        validateFinancialRequest(request,req.getAmount(),true);
    }

    private static final List<RequestType> FLOW1_TYPES =
            List.of(RequestType.ADVANCE, RequestType.EXPENSE, RequestType.REIMBURSE);
    private static final RequestType FLOW2_TYPE = RequestType.PROJECT_TOPUP;

    private final RequestRepository requestRepository;
    private final CfoApprovalGroupingRepository cfoApprovalGroupingRepository;
    private final com.mkwang.backend.modules.organization.service.DepartmentService departmentService;
    private final RequestExposureService requestExposure;
    private final AdvanceBalanceRepository advanceBalanceRepository;
    private final FileStorageService fileStorageService;
    private final SystemConfigService settings;
    private final UserService userService;
    private final ProfileService profileService;
    private final ProjectQueryService projectQueryService;
    private final ProjectMemberRepository projectMemberRepository;
    private final CategoryBudgetService categoryBudgetService;
    private final BusinessCodeGenerator codeGenerator;
    private final RequestMapper requestMapper;
    private final com.mkwang.backend.modules.accounting.service.FinancialDocumentService financialDocuments;
    private final com.mkwang.backend.modules.accounting.service.FinancialOperationService financialOperations;
    private final WalletService walletService;
    private final NotificationPublisher notificationPublisher;
    private final AccountingJournalService accountingJournalService;
    private final ReceiptExtractionService receiptExtractionService;

    @Override
    @Transactional(readOnly = true)
    @PreAuthorize("hasAuthority('REQUEST_VIEW_SELF')")
    public PageResponse<RequestSummaryResponse> getMyRequests(Long userId, RequestType type, RequestStatus status, String search,
            java.time.LocalDate from, java.time.LocalDate to, int page, int limit) {
        if (from != null && to != null && from.isAfter(to)) throw new BadRequestException("Ngày bắt đầu phải trước hoặc bằng ngày kết thúc");
        int safePage = Math.max(page, 1);
        int safeLimit = Math.max(limit, 1);
        Pageable pageable = PageRequest.of(safePage - 1, safeLimit, org.springframework.data.domain.Sort.by(
                org.springframework.data.domain.Sort.Direction.DESC, "createdAt", "id"));

        Specification<Request> spec = RequestSpecification.filterMine(userId, type, status, search, from, to);

        Page<RequestSummaryResponse> result = requestRepository
                .findAll(spec, pageable)
                .map(requestMapper::toSummaryResponse);

        return PageResponse.<RequestSummaryResponse>builder()
                .items(result.getContent())
                .total(result.getTotalElements())
                .page(safePage)
                .size(safeLimit)
                .totalPages(result.getTotalPages())
                .build();
    }

    @Override
    @Transactional(readOnly = true)
    @PreAuthorize("hasAuthority('REQUEST_VIEW_SELF')")
    public Object getMyRequestSummary(Long userId, String roleName) {
        Map<RequestStatus, Long> countsByStatus = requestRepository.countByStatusForUser(userId)
                .stream()
                .collect(Collectors.toMap(
                        row -> (RequestStatus) row[0],
                        row -> (Long) row[1]));

        String normalizedRole = roleName == null ? "" : roleName.toUpperCase(java.util.Locale.ROOT);
        long total = countsByStatus.values().stream().mapToLong(Long::longValue).sum();
        long pending = countsByStatus.getOrDefault(RequestStatus.PENDING, 0L);
        long verified = countsByStatus.getOrDefault(RequestStatus.ACCOUNTANT_VERIFIED, 0L);
        long reversed = countsByStatus.getOrDefault(RequestStatus.REVERSED, 0L);

        return switch (normalizedRole) {
            case "EMPLOYEE" -> EmployeeRequestSummaryResponse.builder()
                    .totalRequests(total).pendingApproval(pending).totalVerified(verified).totalReversed(reversed)
                    .totalPendingApproval(countsByStatus.getOrDefault(RequestStatus.PENDING, 0L))
                    .totalApproved(countsByStatus.getOrDefault(RequestStatus.APPROVED_BY_TEAM_LEADER, 0L))
                    .totalRejected(countsByStatus.getOrDefault(RequestStatus.REJECTED, 0L))
                    .totalPaid(countsByStatus.getOrDefault(RequestStatus.PAID, 0L))
                    .totalCancelled(countsByStatus.getOrDefault(RequestStatus.CANCELLED, 0L))
                    .build();

            case "TEAM_LEADER", "TEAMLEADER" -> TeamLeaderRequestSummaryResponse.builder()
                    .totalRequests(total).pendingApproval(pending).totalVerified(verified).totalReversed(reversed)
                    .totalPendingManagerApproval(countsByStatus.getOrDefault(RequestStatus.PENDING, 0L))
                    .totalApproved(countsByStatus.getOrDefault(RequestStatus.APPROVED_BY_MANAGER, 0L))
                    .totalRejected(countsByStatus.getOrDefault(RequestStatus.REJECTED, 0L))
                    .totalPaid(countsByStatus.getOrDefault(RequestStatus.PAID, 0L))
                    .totalCancelled(countsByStatus.getOrDefault(RequestStatus.CANCELLED, 0L))
                    .build();

            case "MANAGER" -> ManagerRequestSummaryResponse.builder()
                    .totalRequests(total).pendingApproval(pending).totalVerified(verified).totalReversed(reversed)
                    .totalPendingCfoApproval(countsByStatus.getOrDefault(RequestStatus.PENDING, 0L))
                    .totalApproved(countsByStatus.getOrDefault(RequestStatus.APPROVED_BY_CFO, 0L))
                    .totalRejected(countsByStatus.getOrDefault(RequestStatus.REJECTED, 0L))
                    .totalPaid(countsByStatus.getOrDefault(RequestStatus.PAID, 0L))
                    .totalCancelled(countsByStatus.getOrDefault(RequestStatus.CANCELLED, 0L))
                    .build();

            default -> throw new BadRequestException("Unsupported role for request summary: " + roleName);
        };
    }

    @Override
    @Transactional(readOnly = true)
    @PreAuthorize("hasAuthority('REQUEST_VIEW_SELF')")
    public RequestDetailResponse getRequestDetail(Long id, Long userId) {
        Request request = requestRepository.findDetailByIdAndRequesterId(id, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Request not found"));

        List<RequestHistoryResponse> timeline = requestRepository.findHistoriesByRequestId(id)
                .stream()
                .map(requestMapper::toHistoryResponse)
                .toList();

        return requestMapper.toDetailResponse(request, timeline, request.getAttachments().isEmpty()
                ? List.of() : receiptExtractionService.getLinkedReceipts(userId, id));
    }

    @Override
    @Transactional
    @PreAuthorize("hasAuthority('REQUEST_CREATE')")
    public RequestDetailResponse createRequest(CreateRequestRequest req, Long userId) {
        User requester = userService.getUserById(userId);
        validateCreateRequest(req, requester);

        Project project = req.getProjectId() != null ? projectQueryService.getProjectEntityById(req.getProjectId()) : null;
        ProjectPhase phase = req.getPhaseId() != null ? projectQueryService.getPhaseEntityById(req.getPhaseId()) : null;
        ExpenseCategory category = req.getCategoryId() != null ? projectQueryService.getCategoryEntityById(req.getCategoryId()) : null;

        AdvanceBalance advanceBalance = req.getType() == RequestType.REIMBURSE
                ? advanceBalanceRepository.getReferenceById(req.getAdvanceBalanceId()) : null;

        Request request = Request.builder()
                .requester(requester)
                .project(project)
                .phase(phase)
                .category(category)
                .advanceBalance(advanceBalance)
                .type(req.getType())
                .description(req.getDescription())
                .status(RequestStatus.PENDING)
                .build();

        request.setSubmittedAmount(req.getAmount());
        request.setRequestCode(codeGenerator.generate(BusinessCodeType.REQUEST, resolveDepartmentCode(requester)));
        validateFinancialRequest(request, request.getAmount(), true);
        List<FileStorage> savedFiles = fileStorageService.saveAll(toFileStorageRequests(req.getAttachments()));
        savedFiles.forEach(request::addAttachment);
        Request saved = requestRepository.save(request);
        linkReceiptExtractions(req.getAttachments(), savedFiles, saved, userId);

        // Flow 1: ADVANCE/EXPENSE/REIMBURSE → notify Team Leader(s) of the project
        if (FLOW1_TYPES.contains(req.getType()) && project != null) {
            List<User> leaders = projectMemberRepository
                    .findByProject_IdAndProjectRole(project.getId(), ProjectRole.LEADER)
                    .stream().map(ProjectMember::getUser).toList();
            notifyAll(leaders, "REQUEST_SUBMITTED",
                    "Yêu cầu mới cần duyệt",
                    requester.getFullName() + " đã gửi yêu cầu " + req.getType()
                            + " - " + saved.getRequestCode(),
                    saved.getId());
        }

        // Flow 2: PROJECT_TOPUP → notify Manager of the project's department
        if (req.getType() == RequestType.PROJECT_TOPUP && project != null
                && project.getDepartment() != null) {
            Long deptId = project.getDepartment().getId();
            List<User> managers = userService.getUsersByDepartmentIdWithProfile(deptId)
                    .stream()
                    .filter(u -> u.getRole() != null && "MANAGER".equals(u.getRole().getName()))
                    .toList();
            notifyAll(managers, "REQUEST_SUBMITTED",
                    "Yêu cầu nạp quỹ dự án cần duyệt",
                    requester.getFullName() + " đã gửi yêu cầu PROJECT_TOPUP"
                            + " - " + saved.getRequestCode(),
                    saved.getId());
        }

        // Flow 3: DEPARTMENT_TOPUP → notify all active CFOs
        if (req.getType() == RequestType.DEPARTMENT_TOPUP) {
            List<User> cfos = userService.getActiveUsersByRoleName("CFO");
            notifyAll(cfos, "REQUEST_SUBMITTED",
                    "Yêu cầu cấp quota phòng ban cần duyệt",
                    requester.getFullName() + " đã gửi yêu cầu DEPARTMENT_TOPUP"
                            + " - " + saved.getRequestCode(),
                    saved.getId());
        }

        return requestMapper.toDetailResponse(saved, List.of(), saved.getAttachments().isEmpty()
                ? List.of() : receiptExtractionService.getLinkedReceipts(userId, saved.getId()));
    }

    @Override
    @Transactional
    @PreAuthorize("hasAuthority('REQUEST_CREATE')")
    public RequestDetailResponse updateRequest(Long id, UpdateRequestRequest req, Long userId) {
        lockRequest(id);
        Request request = requestRepository.findByIdAndRequesterId(id, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Request not found"));

        if (request.getStatus() != RequestStatus.PENDING) {
            throw new BadRequestException("Request cannot be modified after approval");
        }

        if (req.getAmount() != null && req.getAmount().compareTo(request.getAmount()) != 0) {
            request.setSubmittedAmount(req.getAmount());
        }
        if (req.getDescription() != null) {
            request.setDescription(req.getDescription());
        }

        if (req.getAttachments() != null) {
            if (request.requiresProof() && req.getAttachments().isEmpty()) {
                throw new BadRequestException("Attachments required for " + request.getType());
            }

            validateAttachments(req.getAttachments());
            request.getAttachments().clear();
            List<FileStorage> files = fileStorageService.saveAll(toFileStorageRequests(req.getAttachments()));
            files.forEach(request::addAttachment);
            linkReceiptExtractions(req.getAttachments(), files, request, userId);
        } else if (req.getAmount() != null) {
            receiptExtractionService.refreshAmountCheck(userId, id, request.getAmount(),
                    request.getAttachmentFiles().stream().map(FileStorage::getId).toList());
        }

        validateFinancialRequest(request, request.getAmount(), true);
        requestRepository.save(request);
        return getRequestDetail(id, userId);
    }

    @Override
    @Transactional
    @PreAuthorize("hasAuthority('REQUEST_CREATE')")
    public void cancelRequest(Long id, Long userId) {
        lockRequest(id);
        Request request = requestRepository.findByIdAndRequesterId(id, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Request not found"));

        if (!request.isCancellable()) {
            throw new BadRequestException("Request can only be cancelled when PENDING");
        }

        User actor = userService.getUserById(userId);
        request.setStatus(RequestStatus.CANCELLED);
        request.getHistories().add(RequestHistory.builder()
                .request(request)
                .actor(actor)
                .action(RequestAction.CANCEL)
                .statusAfterAction(RequestStatus.CANCELLED)
                .comment(null)
                .build());

        requestRepository.save(request);
    }

    @Override
    @Transactional(readOnly = true)
    @PreAuthorize("hasAuthority('REQUEST_VIEW_SELF')")
    public java.util.List<com.mkwang.backend.modules.request.dto.response.AdvanceBalanceItem> getMyAdvanceBalances(Long userId) {
        return advanceBalanceRepository
                .findByUserIdAndStatusNot(userId, com.mkwang.backend.modules.request.entity.AdvanceBalanceStatus.SETTLED)
                .stream()
                .map(ab -> {
                    Request advance = ab.getAdvanceRequest();
                    return com.mkwang.backend.modules.request.dto.response.AdvanceBalanceItem.builder()
                            .requestId(advance.getId())
                            .id(ab.getId())
                            .requestCode(advance.getRequestCode())
                        .disbursedDate(advance.getPaidAt() == null
                            ? null : advance.getPaidAt().toLocalDate())
                            .originalAmount(ab.getOriginalAmount())
                            .remainingAmount(ab.getRemainingAmount())
                            .status(ab.getStatus())
                            .projectId(advance.getProject() != null ? advance.getProject().getId() : null)
                            .projectName(advance.getProject() != null ? advance.getProject().getName() : null)
                            .phaseId(advance.getPhase() != null ? advance.getPhase().getId() : null)
                            .phaseName(advance.getPhase() != null ? advance.getPhase().getName() : null)
                            .categoryId(advance.getCategory() != null ? advance.getCategory().getId() : null)
                            .categoryName(advance.getCategory() != null ? advance.getCategory().getName() : null)
                            .build();
                })
                .collect(java.util.stream.Collectors.toList());
    }

    @Override
    @Transactional(readOnly = true)
    @PreAuthorize("hasAuthority('REQUEST_APPROVE_TEAM_LEADER')")
    public PageResponse<TlApprovalSummaryResponse> getTlApprovals(
            Long leaderId, RequestType type, RequestStatus status, Long projectId, String search,
            boolean oldestFirst, int page, int size) {

        if (type != null && !FLOW1_TYPES.contains(type)) {
            throw new BadRequestException("Team Leader approvals only support ADVANCE/EXPENSE/REIMBURSE");
        }

        int safePage = Math.max(page, 0);
        int safeSize = Math.max(size, 1);

        List<Long> leaderProjectIds = projectQueryService.getLeaderProjectIds(leaderId);
        if (leaderProjectIds.isEmpty()) {
            return PageResponse.<TlApprovalSummaryResponse>builder()
                    .items(List.of())
                    .total(0L)
                    .page(safePage)
                    .size(safeSize)
                    .totalPages(0)
                    .build();
        }

        Sort sort = oldestFirst && (status == null || status == RequestStatus.PENDING)
                ? Sort.by(Sort.Direction.ASC, "createdAt", "id")
                : Sort.by(Sort.Direction.DESC, "createdAt");
        Pageable pageable = PageRequest.of(safePage, safeSize, sort);
        Specification<Request> spec =
                RequestSpecification.filterForTlApprovals(
                        leaderId, leaderProjectIds, type, status, projectId, search);

        Page<TlApprovalSummaryResponse> result = requestRepository
                .findAll(spec, pageable)
                .map(requestMapper::toTlApprovalSummaryResponse);

        return PageResponse.<TlApprovalSummaryResponse>builder()
                .items(result.getContent())
                .total(result.getTotalElements())
                .page(safePage)
                .size(safeSize)
                .totalPages(result.getTotalPages())
                .build();
    }

    @Override
    @Transactional(readOnly = true)
    @PreAuthorize("hasAuthority('REQUEST_APPROVE_TEAM_LEADER')")
    public com.mkwang.backend.modules.request.dto.response.TlPendingAmountResponse getTlPendingAmount(Long leaderId) {
        List<Long> leaderProjectIds = projectQueryService.getLeaderProjectIds(leaderId);
        BigDecimal pendingAmount = leaderProjectIds.isEmpty()
                ? BigDecimal.ZERO
                : requestRepository.sumPendingAmountForProjects(leaderProjectIds);
        return new com.mkwang.backend.modules.request.dto.response.TlPendingAmountResponse(pendingAmount);
    }

    @Override
    @Transactional(readOnly = true)
    @PreAuthorize("hasAuthority('REQUEST_APPROVE_TEAM_LEADER')")
    public TlApprovalDetailResponse getTlApprovalDetail(Long id, Long leaderId) {
        List<Long> leaderProjectIds = projectQueryService.getLeaderProjectIds(leaderId);
        if (leaderProjectIds.isEmpty()) {
            throw new ResourceNotFoundException("Request not found");
        }

        Request request = requestRepository.findDetailByIdForTl(id, leaderProjectIds)
                .orElseThrow(() -> new ResourceNotFoundException("Request not found"));

        List<RequestHistoryResponse> timeline = requestRepository.findHistoriesByRequestId(id)
                .stream()
                .map(requestMapper::toHistoryResponse)
                .toList();

        return requestMapper.toTlApprovalDetailResponse(request, timeline);
    }

    @Override
    @Transactional
    @PreAuthorize("hasAuthority('REQUEST_APPROVE_TEAM_LEADER')")
    public TlApproveResponse approveTlRequest(Long id, Long leaderId, ApproveRequestRequest req) {
        lockRequest(id);
        List<Long> leaderProjectIds = projectQueryService.getLeaderProjectIds(leaderId);
        if (leaderProjectIds.isEmpty()) {
            throw new ResourceNotFoundException("Request not found");
        }

        Request request = requestRepository.findDetailByIdForTl(id, leaderProjectIds)
                .orElseThrow(() -> new ResourceNotFoundException("Request not found"));

        if (request.getStatus() != RequestStatus.PENDING) {
            throw new BadRequestException("Only PENDING requests can be approved");
        }
        if (!FLOW1_TYPES.contains(request.getType())) {
            throw new BadRequestException("Only ADVANCE/EXPENSE/REIMBURSE requests are handled by Team Leader");
        }
        if (request.getRequester().getId().equals(leaderId)) {
            throw new BadRequestException("Team Leader cannot approve their own request");
        }

        BigDecimal effectiveAmount = req.getApprovedAmount() != null ? req.getApprovedAmount() : request.getAmount();
        if (effectiveAmount.compareTo(request.getAmount()) > 0) {
            throw new BadRequestException("approvedAmount cannot exceed requested amount");
        }

        validateFinancialRequest(request, effectiveAmount, true);
        request.setStatus(RequestStatus.APPROVED_BY_TEAM_LEADER);
        request.setApprovedAmount(effectiveAmount);

        User actor = userService.getUserById(leaderId);
        request.getHistories().add(RequestHistory.builder()
                .request(request)
                .actor(actor)
                .action(RequestAction.APPROVE)
                .statusAfterAction(RequestStatus.APPROVED_BY_TEAM_LEADER)
                .comment(req.getComment())
                .build());

        requestRepository.save(request);

        if (request.getType() == RequestType.ADVANCE || request.getType() == RequestType.EXPENSE) {
            walletService.lockFunds(WalletOwnerType.PROJECT, request.getProject().getId(), effectiveAmount);
            request.reserve(effectiveAmount);
            requestRepository.save(request);
        }

        List<User> accountants = userService.getActiveUsersByRoleName("ACCOUNTANT");
        notifyAll(accountants, "REQUEST_APPROVED_BY_TL",
                "Yêu cầu chờ giải ngân",
                request.getRequestCode() + " đã được Team Leader duyệt. "
                        + "Cần giải ngân " + formatAmount(effectiveAmount) + " VND.",
                request.getId());

        return requestMapper.toTlApproveResponse(request, req.getComment());
    }

    @Override
    @Transactional
    @PreAuthorize("hasAuthority('REQUEST_APPROVE_TEAM_LEADER')")
    public TlRejectResponse rejectTlRequest(Long id, Long leaderId, RejectRequestRequest req) {
        lockRequest(id);
        List<Long> leaderProjectIds = projectQueryService.getLeaderProjectIds(leaderId);
        if (leaderProjectIds.isEmpty()) {
            throw new ResourceNotFoundException("Request not found");
        }

        Request request = requestRepository.findDetailByIdForTl(id, leaderProjectIds)
                .orElseThrow(() -> new ResourceNotFoundException("Request not found"));

        if (request.getStatus() != RequestStatus.PENDING) {
            throw new BadRequestException("Only PENDING requests can be rejected");
        }
        if (!FLOW1_TYPES.contains(request.getType())) {
            throw new BadRequestException("Only ADVANCE/EXPENSE/REIMBURSE requests are handled by Team Leader");
        }
        if (request.getRequester().getId().equals(leaderId)) {
            throw new BadRequestException("Team Leader cannot reject their own request");
        }

        request.setStatus(RequestStatus.REJECTED);
        request.setRejectReason(req.getReason());

        User actor = userService.getUserById(leaderId);
        request.getHistories().add(RequestHistory.builder()
                .request(request)
                .actor(actor)
                .action(RequestAction.REJECT)
                .statusAfterAction(RequestStatus.REJECTED)
                .comment(req.getReason())
                .build());

        requestRepository.save(request);

        notify(request.getRequester(), "REQUEST_REJECTED",
                "Yêu cầu bị từ chối",
                "Yêu cầu " + request.getRequestCode() + " đã bị Team Leader từ chối. "
                        + "Lý do: " + req.getReason(),
                request.getId());

        return requestMapper.toTlRejectResponse(request);
    }

    @Override
    @Transactional(readOnly = true)
    @PreAuthorize("hasAuthority('REQUEST_APPROVE_PROJECT_TOPUP')")
    public PageResponse<ManagerApprovalSummaryResponse> getManagerApprovals(
            Long managerId, RequestStatus status, String search, int page, int size) {
        int safePage = Math.max(page, 0);
        int safeSize = Math.max(size, 1);
        RequestStatus safeStatus = status != null ? status : RequestStatus.PENDING;

        Long departmentId = getManagerDepartmentId(managerId);

        Pageable pageable = PageRequest.of(safePage, safeSize, Sort.by(Sort.Direction.DESC, "createdAt"));
        Specification<Request> spec = RequestSpecification.filterForManagerApprovals(departmentId, safeStatus, search);

        Page<ManagerApprovalSummaryResponse> result = requestRepository
                .findAll(spec, pageable)
                .map(requestMapper::toManagerApprovalSummaryResponse);

        return PageResponse.<ManagerApprovalSummaryResponse>builder()
                .items(result.getContent())
                .total(result.getTotalElements())
                .page(safePage)
                .size(safeSize)
                .totalPages(result.getTotalPages())
                .build();
    }

    @Override
    @Transactional(readOnly = true)
    @PreAuthorize("hasAuthority('REQUEST_APPROVE_PROJECT_TOPUP')")
    public ManagerApprovalDetailResponse getManagerApprovalDetail(Long id, Long managerId) {
        Long departmentId = getManagerDepartmentId(managerId);

        Request request = requestRepository.findDetailByIdForManager(id, departmentId)
                .orElseThrow(() -> new ResourceNotFoundException("Request not found"));

        List<RequestHistoryResponse> timeline = requestRepository.findHistoriesByRequestId(id)
                .stream()
                .map(requestMapper::toHistoryResponse)
                .toList();

        BigDecimal departmentAvailableBalance = walletService
                .getWallet(WalletOwnerType.DEPARTMENT, departmentId)
                .getAvailableBalance();

        return requestMapper.toManagerApprovalDetailResponse(request, timeline, departmentAvailableBalance);
    }

    @Override
    @Transactional
    @PreAuthorize("hasAuthority('REQUEST_APPROVE_PROJECT_TOPUP')")
    public ManagerApproveResponse approveManagerRequest(Long id, Long managerId, ApproveRequestRequest req) {
        lockRequest(id);
        Long departmentId = getManagerDepartmentId(managerId);

        Request request = requestRepository.findDetailByIdForManager(id, departmentId)
                .orElseThrow(() -> new ResourceNotFoundException("Request not found"));

        if (request.getStatus() != RequestStatus.PENDING) {
            throw new BadRequestException("Only PENDING requests can be approved");
        }
        if (request.getType() != FLOW2_TYPE) {
            throw new BadRequestException("Only PROJECT_TOPUP requests are handled by Manager");
        }

        BigDecimal effectiveAmount = req.getApprovedAmount() != null ? req.getApprovedAmount() : request.getAmount();
        if (effectiveAmount.compareTo(request.getAmount()) > 0) {
            throw new BadRequestException("approvedAmount cannot exceed requested amount");
        }

        User actor = userService.getUserById(managerId);

        request.setStatus(RequestStatus.APPROVED_BY_MANAGER);
        request.setApprovedAmount(effectiveAmount);
        request.getHistories().add(RequestHistory.builder()
                .request(request)
                .actor(actor)
                .action(RequestAction.APPROVE)
                .statusAfterAction(RequestStatus.APPROVED_BY_MANAGER)
                .comment(req.getComment())
                .build());

        Long projectId = request.getProject().getId();
        Project lockedProject = projectQueryService.lockFinancialProject(projectId);
        // The scoped detail query may have hydrated Project before a concurrent approver released the lock.
        entityManager.refresh(lockedProject);
        // validateFinancialRequest already blocks submitting a PROJECT_TOPUP for a non-ACTIVE project,
        // but the project's status can change while this request sits PENDING — re-check at approval time.
        if (lockedProject.getStatus() != com.mkwang.backend.modules.project.entity.ProjectStatus.ACTIVE) {
            throw new BadRequestException("Dự án không còn hoạt động, không thể cấp vốn");
        }
        if (lockedProject.getAvailableBudget().add(lockedProject.getTotalSpent()).add(effectiveAmount).compareTo(lockedProject.getTotalBudget()) > 0) {
            throw new BadRequestException("Cấp vốn vượt ngân sách kế hoạch của dự án");
        }
        var allocationTransaction = walletService.transfer(
                WalletOwnerType.DEPARTMENT, departmentId,
                WalletOwnerType.PROJECT, projectId,
                effectiveAmount,
                TransactionType.PROJECT_QUOTA_ALLOCATION,
                ReferenceType.REQUEST, request.getId(),
                "PROJECT_TOPUP approved by manager — request " + request.getRequestCode()
        );
        departmentService.allocateToProject(departmentId, effectiveAmount);

        lockedProject.addBudget(effectiveAmount);

        request.setStatus(RequestStatus.PAID);
        request.setPaidAt(LocalDateTime.now());
        request.getHistories().add(RequestHistory.builder()
                .request(request)
                .actor(actor)
                .action(RequestAction.PAYOUT)
                .statusAfterAction(RequestStatus.PAID)
                .comment("Auto-paid on manager approval")
                .build());

        requestRepository.save(request);
        String departmentName = request.getProject().getDepartment().getName();
        accountingJournalService.recordProjectAllocation(request, allocationTransaction, departmentName);

        notify(request.getRequester(), "PROJECT_TOPUP_APPROVED",
                "Yêu cầu nạp quỹ dự án được duyệt",
                "Yêu cầu " + request.getRequestCode() + " đã được Manager duyệt. "
                        + formatAmount(effectiveAmount) + " VND đã được chuyển vào quỹ dự án.",
                request.getId());

        return requestMapper.toManagerApproveResponse(request, req.getComment());
    }

    @Override
    @Transactional
    @PreAuthorize("hasAuthority('REQUEST_APPROVE_PROJECT_TOPUP')")
    public ManagerRejectResponse rejectManagerRequest(Long id, Long managerId, RejectRequestRequest req) {
        lockRequest(id);
        Long departmentId = getManagerDepartmentId(managerId);

        Request request = requestRepository.findDetailByIdForManager(id, departmentId)
                .orElseThrow(() -> new ResourceNotFoundException("Request not found"));

        if (request.getStatus() != RequestStatus.PENDING) {
            throw new BadRequestException("Only PENDING requests can be rejected");
        }
        if (request.getType() != FLOW2_TYPE) {
            throw new BadRequestException("Only PROJECT_TOPUP requests are handled by Manager");
        }

        request.setStatus(RequestStatus.REJECTED);
        request.setRejectReason(req.getReason());

        User actor = userService.getUserById(managerId);
        request.getHistories().add(RequestHistory.builder()
                .request(request)
                .actor(actor)
                .action(RequestAction.REJECT)
                .statusAfterAction(RequestStatus.REJECTED)
                .comment(req.getReason())
                .build());

        requestRepository.save(request);

        notify(request.getRequester(), "PROJECT_TOPUP_REJECTED",
                "Yêu cầu nạp quỹ dự án bị từ chối",
                "Yêu cầu " + request.getRequestCode() + " đã bị Manager từ chối. "
                        + "Lý do: " + req.getReason(),
                request.getId());

        return requestMapper.toManagerRejectResponse(request);
    }

    @Override
    @Transactional(readOnly = true)
    @PreAuthorize("hasAuthority('REQUEST_APPROVE_DEPT_TOPUP')")
    public PageResponse<CfoApprovalSummaryResponse> getCfoApprovals(
            RequestStatus status, String search, Long departmentId, boolean unassignedDepartment, int page, int size) {
        if (departmentId != null && (departmentId <= 0 || unassignedDepartment)) {
            throw new BadRequestException("Bộ lọc phòng ban không hợp lệ");
        }
        int safePage = Math.max(page, 0);
        int safeSize = Math.max(size, 1);
        RequestStatus safeStatus = status != null ? status : RequestStatus.PENDING;
        Pageable pageable = PageRequest.of(safePage, safeSize, Sort.by(Sort.Direction.DESC, "createdAt", "id"));
        Specification<Request> spec = RequestSpecification.filterForCfoApprovals(
                safeStatus, search, departmentId, unassignedDepartment);

        Page<CfoApprovalSummaryResponse> result = requestRepository
                .findAll(spec, pageable)
                .map(request -> requestMapper.toCfoApprovalSummaryResponse(
                        request,
                        getDepartmentWalletAvailableBalance(request)
                ));

        return PageResponse.<CfoApprovalSummaryResponse>builder()
                .items(result.getContent())
                .total(result.getTotalElements())
                .page(safePage)
                .size(safeSize)
                .totalPages(result.getTotalPages())
                .build();
    }

    @Override
    @Transactional(readOnly = true)
    @PreAuthorize("hasAuthority('REQUEST_APPROVE_DEPT_TOPUP')")
    public List<CfoPendingDepartmentResponse> getCfoPendingDepartmentGroups(String search) {
        return cfoApprovalGroupingRepository.groupPendingByDepartment(search);
    }

    @Override
    @Transactional(readOnly = true)
    @PreAuthorize("hasAuthority('REQUEST_APPROVE_DEPT_TOPUP')")
    public CfoApprovalDetailResponse getCfoApprovalDetail(Long id) {
        Request request = requestRepository.findDetailByIdForCfo(id)
                .orElseThrow(() -> new ResourceNotFoundException("Request not found"));

        List<RequestHistoryResponse> timeline = requestRepository.findHistoriesByRequestId(id)
                .stream()
                .map(requestMapper::toHistoryResponse)
                .toList();

        java.math.BigDecimal cfBalance = walletService.getWallet(
                com.mkwang.backend.modules.wallet.entity.WalletOwnerType.COMPANY_FUND, 1L).getBalance();

        BigDecimal departmentAvailableBalance = getDepartmentWalletAvailableBalance(request);

        return requestMapper.toCfoApprovalDetailResponse(request, timeline, cfBalance, departmentAvailableBalance);
    }

    @Override
    @Transactional
    @PreAuthorize("hasAuthority('REQUEST_APPROVE_DEPT_TOPUP')")
    public CfoApproveResponse approveCfoRequest(Long id, Long cfoId, ApproveRequestRequest req) {
        lockRequest(id);
        Request request = requestRepository.findDetailByIdForCfo(id)
                .orElseThrow(() -> new ResourceNotFoundException("Request not found"));

        if (request.getStatus() != RequestStatus.PENDING) {
            throw new BadRequestException("Only PENDING requests can be approved");
        }
        if (request.getRequester().getDepartment() == null) {
            throw new BadRequestException("Không thể duyệt vì yêu cầu chưa xác định phòng ban");
        }

        BigDecimal effectiveAmount = req.getApprovedAmount() != null ? req.getApprovedAmount() : request.getAmount();
        if (effectiveAmount.compareTo(request.getAmount()) > 0) {
            throw new BadRequestException("approvedAmount cannot exceed requested amount");
        }

        User actor = userService.getUserById(cfoId);

        request.setStatus(RequestStatus.APPROVED_BY_CFO);
        request.setApprovedAmount(effectiveAmount);
        request.getHistories().add(RequestHistory.builder()
                .request(request)
                .actor(actor)
                .action(RequestAction.APPROVE)
                .statusAfterAction(RequestStatus.APPROVED_BY_CFO)
                .comment(req.getComment())
                .build());

        CfoApproveResponse response = requestMapper.toCfoApproveResponse(request, req.getComment());

        Long departmentId = request.getRequester().getDepartment().getId();
        var allocationTransaction = walletService.transfer(
                WalletOwnerType.COMPANY_FUND, 1L,
                WalletOwnerType.DEPARTMENT, departmentId,
                effectiveAmount,
                TransactionType.DEPT_QUOTA_ALLOCATION,
                ReferenceType.REQUEST, request.getId(),
                "DEPARTMENT_TOPUP approved by CFO — request " + request.getRequestCode()
        );
        departmentService.receiveQuota(departmentId, effectiveAmount);

        request.setStatus(RequestStatus.PAID);
        request.setPaidAt(LocalDateTime.now());
        request.getHistories().add(RequestHistory.builder()
                .request(request)
                .actor(actor)
                .action(RequestAction.PAYOUT)
                .statusAfterAction(RequestStatus.PAID)
                .comment("Auto-paid on CFO approval")
                .build());

        requestRepository.save(request);
        String departmentName = request.getRequester().getDepartment() == null
                ? "Phòng ban không xác định" : request.getRequester().getDepartment().getName();
        accountingJournalService.recordDepartmentAllocation(request, allocationTransaction, departmentName);

        notify(request.getRequester(), "DEPT_TOPUP_APPROVED",
                "Yêu cầu nạp ngân sách phòng ban được duyệt",
                "Yêu cầu " + request.getRequestCode() + " đã được CFO duyệt. "
                        + formatAmount(effectiveAmount) + " VND đã được chuyển vào quỹ phòng ban.",
                request.getId());

        return response;
    }

    @Override
    @Transactional
    @PreAuthorize("hasAuthority('REQUEST_APPROVE_DEPT_TOPUP')")
    public CfoRejectResponse rejectCfoRequest(Long id, Long cfoId, RejectRequestRequest req) {
        lockRequest(id);
        Request request = requestRepository.findDetailByIdForCfo(id)
                .orElseThrow(() -> new ResourceNotFoundException("Request not found"));

        if (request.getStatus() != RequestStatus.PENDING) {
            throw new BadRequestException("Only PENDING requests can be rejected");
        }

        request.setStatus(RequestStatus.REJECTED);
        request.setRejectReason(req.getReason());

        User actor = userService.getUserById(cfoId);
        request.getHistories().add(RequestHistory.builder()
                .request(request)
                .actor(actor)
                .action(RequestAction.REJECT)
                .statusAfterAction(RequestStatus.REJECTED)
                .comment(req.getReason())
                .build());

        requestRepository.save(request);

        notify(request.getRequester(), "DEPT_TOPUP_REJECTED",
                "Yêu cầu nạp ngân sách phòng ban bị từ chối",
                "Yêu cầu " + request.getRequestCode() + " đã bị CFO từ chối. "
                        + "Lý do: " + req.getReason(),
                request.getId());

        return requestMapper.toCfoRejectResponse(request);
    }

    @Override
    @Transactional(readOnly = true)
    @PreAuthorize("hasAuthority('REQUEST_VIEW_APPROVED')")
    public PageResponse<AccountantDisbursementSummaryResponse> getAccountantDisbursements(
            RequestType type, String search, int page, int size) {

        if (type != null && !FLOW1_TYPES.contains(type)) {
            throw new BadRequestException("Accountant disbursements only support ADVANCE/EXPENSE/REIMBURSE");
        }

        int safePage = Math.max(page, 0);
        int safeSize = Math.max(size, 1);
        Pageable pageable = PageRequest.of(safePage, safeSize, Sort.by(Sort.Direction.DESC, "createdAt"));
        Specification<Request> spec = RequestSpecification.filterForAccountantDisbursements(type, search);

        Page<AccountantDisbursementSummaryResponse> result = requestRepository
                .findAll(spec, pageable)
                .map(requestMapper::toAccountantDisbursementSummaryResponse);

        return PageResponse.<AccountantDisbursementSummaryResponse>builder()
                .items(result.getContent())
                .total(result.getTotalElements())
                .page(safePage)
                .size(safeSize)
                .totalPages(result.getTotalPages())
                .build();
    }

    @Override
    @Transactional(readOnly = true)
    @PreAuthorize("hasAuthority('REQUEST_VIEW_APPROVED')")
    public AccountantDisbursementDetailResponse getAccountantDisbursementDetail(Long id) {
        Request request = requestRepository.findDetailByIdForAccountant(id)
                .orElseThrow(() -> new ResourceNotFoundException("Request not found"));

        List<RequestHistoryResponse> timeline = requestRepository.findHistoriesByRequestId(id)
                .stream()
                .map(requestMapper::toHistoryResponse)
                .toList();

        return requestMapper.toAccountantDisbursementDetailResponse(request, timeline);
    }

    @Override
    @Transactional(readOnly = true)
    @PreAuthorize("hasAuthority('REQUEST_VIEW_APPROVED')")
    public DisbursementBudgetContextResponse getAccountantDisbursementBudgetContext(Long id) {
        Request request = requestRepository.findDetailByIdForAccountant(id)
                .orElseThrow(() -> new ResourceNotFoundException("Request not found"));
        if (request.getProject() == null || request.getPhase() == null) {
            throw new BadRequestException("Yêu cầu chưa được gắn dự án và giai đoạn nên không thể đối chiếu ngân sách");
        }

        var projectBudget = accountingJournalService.getBudgetExposureForProject(request.getProject().getId());
        var phaseBudget = projectBudget.phases().stream()
                .filter(item -> item.phaseId().equals(request.getPhase().getId()))
                .findFirst()
                .orElseThrow(() -> new ResourceNotFoundException("Phase budget not found"));
        var categoryBudget = request.getCategory() == null ? null : phaseBudget.categories().stream()
                .filter(item -> item.categoryId().equals(request.getCategory().getId()))
                .findFirst().orElse(null);

        boolean pendingRequest = request.getStatus() == RequestStatus.APPROVED_BY_TEAM_LEADER;
        boolean hasOwnReservation = pendingRequest
                && (request.getType() == RequestType.ADVANCE || request.getType() == RequestType.EXPENSE);
        BigDecimal ownReservation = hasOwnReservation && request.getReservedAmount() != null
                ? request.getReservedAmount() : BigDecimal.ZERO;
        boolean budgetAlreadyRecognized = request.getType() == RequestType.EXPENSE
                && request.getStatus() == RequestStatus.ACCOUNTANT_VERIFIED;
        BigDecimal requestAmount = request.getApprovedAmount() == null ? BigDecimal.ZERO : request.getApprovedAmount();
        boolean createsBudgetExposure = (pendingRequest
                && (request.getType() == RequestType.ADVANCE || request.getType() == RequestType.EXPENSE))
                || budgetAlreadyRecognized;
        BigDecimal amountToCommit = createsBudgetExposure ? requestAmount : BigDecimal.ZERO;
        BigDecimal recognizedBeforeRequest = budgetAlreadyRecognized ? requestAmount : BigDecimal.ZERO;

        DisbursementBudgetContextResponse.Scope projectScope = toBudgetScope(projectBudget.totalBudget(),
                projectBudget.recognizedExpense().subtract(recognizedBeforeRequest), projectBudget.lockedForRequests().subtract(ownReservation),
                projectBudget.openAdvance(), amountToCommit);
        DisbursementBudgetContextResponse.Scope phaseScope = toBudgetScope(phaseBudget.budgetLimit(),
                phaseBudget.recognizedExpense().subtract(recognizedBeforeRequest), phaseBudget.lockedForRequests().subtract(ownReservation),
                phaseBudget.openAdvance(), amountToCommit);
        DisbursementBudgetContextResponse.Scope categoryScope = categoryBudget == null ? null : toBudgetScope(
                categoryBudget.budgetLimit(), categoryBudget.recognizedExpense().subtract(recognizedBeforeRequest),
                categoryBudget.lockedForRequests().subtract(ownReservation), categoryBudget.openAdvance(), amountToCommit);

        return new DisbursementBudgetContextResponse(projectBudget.projectCode(), projectBudget.projectName(),
                request.getPhase().getPhaseCode(), phaseBudget.phaseName(),
                request.getCategory() == null ? null : request.getCategory().getName(),
                request.getApprovedAmount(), LocalDateTime.now(), projectScope, phaseScope, categoryScope);
    }

    private DisbursementBudgetContextResponse.Scope toBudgetScope(BigDecimal limit, BigDecimal expense,
            BigDecimal lockedOther, BigDecimal openAdvance, BigDecimal amountToCommit) {
        BigDecimal safeLimit = limit == null ? BigDecimal.ZERO : limit;
        BigDecimal safeExpense = expense == null ? BigDecimal.ZERO : expense;
        BigDecimal safeLocked = lockedOther == null ? BigDecimal.ZERO : lockedOther.max(BigDecimal.ZERO);
        BigDecimal safeAdvance = openAdvance == null ? BigDecimal.ZERO : openAdvance;
        BigDecimal available = safeLimit.subtract(safeExpense).subtract(safeLocked).subtract(safeAdvance);
        return new DisbursementBudgetContextResponse.Scope(safeLimit, safeExpense, safeLocked, safeAdvance,
                available, available.subtract(amountToCommit));
    }

    @Override
    @Transactional(noRollbackFor = {UnauthorizedException.class, LockedException.class})
    @PreAuthorize("hasAuthority('REQUEST_PAYOUT')")
    public DisburseResponse disburse(Long id, Long accountantId, DisburseRequest req) {
        lockRequest(id);
        PinVerifyResponse pinResult = profileService.verifyMyPin(accountantId, new VerifyMyPinRequest(req.getPin()));
        if (!pinResult.isValid()) {
            throw new UnauthorizedException("PIN không đúng");
        }

        Request request = requestRepository.findDetailByIdForAccountant(id)
                .orElseThrow(() -> new ResourceNotFoundException("Request not found"));

        if (request.getStatus() != RequestStatus.APPROVED_BY_TEAM_LEADER) {
            throw new BadRequestException("Only APPROVED_BY_TEAM_LEADER requests can be disbursed");
        }

        BigDecimal amount = request.getApprovedAmount();
        if (amount == null || amount.compareTo(BigDecimal.ZERO) <= 0) {
            throw new BadRequestException("approvedAmount is required before disbursement");
        }
        if ((request.getType() == RequestType.ADVANCE || request.getType() == RequestType.EXPENSE)
                && (request.getReservedAmount() == null || request.getReservedAmount().compareTo(amount) < 0)) {
            throw new BadRequestException("The request does not have enough reserved funds for this payout");
        }

        validateFinancialRequest(request, amount, request.getType() != RequestType.REIMBURSE);
        String description = (req.getNote() != null && !req.getNote().isBlank())
                ? req.getNote().trim()
                : request.getType() + " payout - " + request.getRequestCode();

        String transactionCode = null;
        User actor = userService.getUserById(accountantId);

        if (request.getType() == RequestType.EXPENSE) {
            if (request.getAttachmentFiles().isEmpty()) {
                throw new BadRequestException("EXPENSE cannot be verified without supporting documents");
            }
            financialDocuments.allocate(request.getId(), amount, accountantId, req.getDocuments());
            request.getProject().deductBudget(amount);
            if (request.getPhase() != null) request.getPhase().addSpent(amount);
            if (request.getPhase() != null && request.getCategory() != null) {
                categoryBudgetService.incrementSpent(request.getPhase().getId(), request.getCategory().getId(), amount);
            }
            request.setStatus(RequestStatus.ACCOUNTANT_VERIFIED);
            request.getHistories().add(RequestHistory.builder().request(request).actor(actor)
                    .action(RequestAction.VERIFY).statusAfterAction(RequestStatus.ACCOUNTANT_VERIFIED)
                    .comment(req.getNote()).build());
            requestRepository.save(request);
            accountingJournalService.recordExpenseVerified(request);
            notify(request.getRequester(), "EXPENSE_VERIFIED", "Chi phí đã được xác nhận",
                    "Chứng từ của yêu cầu " + request.getRequestCode()
                            + " đã hợp lệ. Khoản hoàn chi đang chờ Kế toán thanh toán.", request.getId());
            return requestMapper.toDisburseResponse(request, null);
        }

        if (request.getType() == RequestType.ADVANCE) {
            Long projectId = request.getProject().getId();
            Long requesterId = request.getRequester().getId();

            var txn = walletService.settleAndTransfer(
                    WalletOwnerType.PROJECT, projectId,
                    WalletOwnerType.USER, requesterId,
                    amount,
                    TransactionType.REQUEST_PAYMENT,
                    ReferenceType.REQUEST, request.getId(),
                    description
            );
            transactionCode = txn.getTransactionCode();
            request.consumeReservation(amount);

            AdvanceBalance advanceBalance = AdvanceBalance.builder().user(request.getRequester())
                    .advanceRequest(request).originalAmount(amount).remainingAmount(amount).build();
            advanceBalanceRepository.save(advanceBalance);
            accountingJournalService.recordAdvanceDisbursed(request, advanceBalance, txn);
        } else if (request.getType() == RequestType.REIMBURSE) {
            financialDocuments.allocate(request.getId(), amount, accountantId, req.getDocuments());
            AdvanceBalance advanceBalance = request.getAdvanceBalance(); // locked by validateFinancialRequest
            advanceBalance.reimburse(amount);
            advanceBalanceRepository.save(advanceBalance);
            request.getProject().deductBudget(amount);
            if (request.getPhase() != null) request.getPhase().addSpent(amount);
            if (request.getPhase() != null && request.getCategory() != null) {
                categoryBudgetService.incrementSpent(request.getPhase().getId(), request.getCategory().getId(), amount);
            }
            accountingJournalService.recordReimburseSettled(request, advanceBalance);
        }

        request.setStatus(RequestStatus.PAID);
        request.setPaidAt(LocalDateTime.now());
        request.getHistories().add(RequestHistory.builder()
                .request(request)
                .actor(actor)
                .action(RequestAction.PAYOUT)
                .statusAfterAction(RequestStatus.PAID)
                .comment(req.getNote())
                .build());

        requestRepository.save(request);

        String message = request.getType() == RequestType.ADVANCE
                ? formatAmount(amount) + " VND đã được tạm ứng vào ví của bạn cho yêu cầu " + request.getRequestCode() + "."
                : "Chứng từ quyết toán của yêu cầu " + request.getRequestCode() + " đã được ghi nhận.";
        notify(request.getRequester(), "REQUEST_PAID", "Yêu cầu đã được xử lý", message, request.getId());

        return requestMapper.toDisburseResponse(request, transactionCode);
    }

    @Override
    @Transactional(noRollbackFor = {UnauthorizedException.class, LockedException.class})
    @PreAuthorize("hasAuthority('REQUEST_PAYOUT')")
    public DisburseResponse payExpense(Long id, Long accountantId, DisburseRequest req) {
        lockRequest(id);
        PinVerifyResponse pinResult = profileService.verifyMyPin(accountantId, new VerifyMyPinRequest(req.getPin()));
        if (!pinResult.isValid()) throw new UnauthorizedException("PIN không đúng");
        Request request = requestRepository.findDetailByIdForAccountant(id)
                .orElseThrow(() -> new ResourceNotFoundException("Request not found"));
        if (request.getType() != RequestType.EXPENSE || request.getStatus() != RequestStatus.ACCOUNTANT_VERIFIED) {
            throw new BadRequestException("Only verified EXPENSE requests can be paid");
        }
        BigDecimal amount = request.getApprovedAmount();
        if (request.getReservedAmount() == null || request.getReservedAmount().compareTo(amount) < 0) {
            throw new BadRequestException("The request does not have enough reserved funds for this reimbursement");
        }
        String description = req.getNote() == null || req.getNote().isBlank()
                ? "Hoàn chi " + request.getRequestCode() : req.getNote().trim();
        var transaction = walletService.settleAndTransfer(WalletOwnerType.PROJECT, request.getProject().getId(),
                WalletOwnerType.USER, request.getRequester().getId(), amount, TransactionType.REQUEST_PAYMENT,
                ReferenceType.REQUEST, request.getId(), description);
        accountingJournalService.recordExpensePaid(request, transaction);
        request.consumeReservation(amount);
        User actor = userService.getUserById(accountantId);
        request.setStatus(RequestStatus.PAID);
        request.setPaidAt(LocalDateTime.now());
        request.getHistories().add(RequestHistory.builder().request(request).actor(actor).action(RequestAction.PAYOUT)
                .statusAfterAction(RequestStatus.PAID).comment(req.getNote()).build());
        requestRepository.save(request);
        notify(request.getRequester(), "EXPENSE_PAID", "Khoản hoàn chi đã được thanh toán",
                formatAmount(amount) + " VND đã được chuyển vào ví của bạn cho yêu cầu " + request.getRequestCode() + ".",
                request.getId());
        return requestMapper.toDisburseResponse(request, transaction.getTransactionCode());
    }

    @Override
    @Transactional
    @PreAuthorize("hasAuthority('REQUEST_VIEW_SELF')")
    public AdvanceReturnResponse returnAdvanceBalance(Long advanceBalanceId, Long userId, AdvanceReturnRequest request) {
        return financialOperations.execute(userId,"ADVANCE_RETURN",request.idempotencyKey(),
                java.util.List.of(advanceBalanceId,request.amount(),request.note()==null?"":request.note().trim()),
                AdvanceReturnResponse.class,()->performAdvanceReturn(advanceBalanceId,userId,request));
    }

    private AdvanceReturnResponse performAdvanceReturn(Long advanceBalanceId, Long userId, AdvanceReturnRequest request) {
        userService.lockFinancialScope(userId);
        AdvanceBalance observed = advanceBalanceRepository.findById(advanceBalanceId)
                .orElseThrow(() -> new ResourceNotFoundException("AdvanceBalance", "id", advanceBalanceId));
        if (!observed.getUser().getId().equals(userId)) throw new BadRequestException("Advance balance does not belong to you");
        projectQueryService.lockFinancialProject(observed.getAdvanceRequest().getProject().getId());
        AdvanceBalance balance = advanceBalanceRepository.findByIdForUpdate(advanceBalanceId)
                .orElseThrow(() -> new ResourceNotFoundException("AdvanceBalance", "id", advanceBalanceId));
        if (!balance.getUser().getId().equals(userId)) throw new BadRequestException("Advance balance does not belong to you");
        Request advanceRequest = balance.getAdvanceRequest();
        Long projectId = advanceRequest.getProject().getId();
        String description = request.note() == null || request.note().isBlank()
                ? "Hoàn tiền tạm ứng " + advanceRequest.getRequestCode() : request.note().trim();
        balance.returnCash(request.amount());
        var transaction = walletService.transfer(WalletOwnerType.USER, userId, WalletOwnerType.PROJECT, projectId,
                request.amount(), TransactionType.ADVANCE_RETURN, ReferenceType.ADVANCE_BALANCE,
                balance.getId(), description);
        advanceBalanceRepository.save(balance);
        accountingJournalService.recordAdvanceReturned(balance, transaction, request.amount(), description);
        return new AdvanceReturnResponse(balance.getId(), transaction.getTransactionCode(), request.amount(), balance.getRemainingAmount());
    }

    @Override
    @Transactional
    @PreAuthorize("hasAuthority('REQUEST_PAYOUT')")
    public AccountantRejectResponse accountantReject(Long id, Long accountantId, RejectRequestRequest req) {
        lockRequest(id);
        Request request = requestRepository.findDetailByIdForAccountant(id)
                .orElseThrow(() -> new ResourceNotFoundException("Request not found"));

        if (request.getStatus() != RequestStatus.APPROVED_BY_TEAM_LEADER) {
            throw new BadRequestException("Only APPROVED_BY_TEAM_LEADER requests can be rejected at this stage");
        }

        if ((request.getType() == RequestType.ADVANCE || request.getType() == RequestType.EXPENSE)
                && request.getReservedAmount() != null && request.getReservedAmount().signum() > 0) {
            walletService.unlockFunds(
                    WalletOwnerType.PROJECT,
                    request.getProject().getId(),
                    request.releaseReservation()
            );
        }

        User actor = userService.getUserById(accountantId);
        request.setStatus(RequestStatus.REJECTED);
        request.setRejectReason(req.getReason());
        request.getHistories().add(RequestHistory.builder()
                .request(request)
                .actor(actor)
                .action(RequestAction.REJECT)
                .statusAfterAction(RequestStatus.REJECTED)
                .comment(req.getReason())
                .build());

        requestRepository.save(request);

        notify(request.getRequester(), "REQUEST_REJECTED",
                "Yêu cầu bị từ chối",
                "Yêu cầu " + request.getRequestCode() + " đã bị kế toán từ chối. "
                        + "Lý do: " + req.getReason(),
                request.getId());

        return requestMapper.toAccountantRejectResponse(request);
    }

    private void validateCreateRequest(CreateRequestRequest req, User requester) {
        RequestType type = req.getType();
        validateRoleAllowedType(type, requester);

        boolean hasAttachments = req.getAttachments() != null && !req.getAttachments().isEmpty();

        switch (type) {
            case ADVANCE, EXPENSE, REIMBURSE -> {
                requireNotNull(req.getProjectId(), "projectId is required for type " + type);
                requireNotNull(req.getPhaseId(), "phaseId is required for type " + type);
                requireNotNull(req.getCategoryId(), "categoryId is required for type " + type);
            }
            case PROJECT_TOPUP -> {
                requireNotNull(req.getProjectId(), "projectId is required for type " + type);
                requireNull(req.getPhaseId(), "phaseId must be null for type PROJECT_TOPUP");
                requireNull(req.getCategoryId(), "categoryId must be null for type PROJECT_TOPUP");
                requireNull(req.getAdvanceBalanceId(), "advanceBalanceId must be null for type PROJECT_TOPUP");
                if (hasAttachments) {
                    throw new BadRequestException("Attachments are not allowed for type PROJECT_TOPUP");
                }
            }
            case DEPARTMENT_TOPUP -> {
                requireNull(req.getProjectId(), "projectId must be null for type DEPARTMENT_TOPUP");
                requireNull(req.getPhaseId(), "phaseId must be null for type DEPARTMENT_TOPUP");
                requireNull(req.getCategoryId(), "categoryId must be null for type DEPARTMENT_TOPUP");
                requireNull(req.getAdvanceBalanceId(), "advanceBalanceId must be null for type DEPARTMENT_TOPUP");
                if (hasAttachments) {
                    throw new BadRequestException("Attachments are not allowed for type DEPARTMENT_TOPUP");
                }
            }
            default -> throw new BadRequestException("Unsupported request type: " + type);
        }

        if (type == RequestType.REIMBURSE) {
            requireNotNull(req.getAdvanceBalanceId(), "advanceBalanceId is required for type REIMBURSE");
        } else {
            requireNull(req.getAdvanceBalanceId(), "advanceBalanceId must be null for type " + type);
        }

        if ((type == RequestType.EXPENSE || type == RequestType.REIMBURSE) && !hasAttachments) {
            throw new BadRequestException("Attachments required for " + type);
        }
        if (hasAttachments) validateAttachments(req.getAttachments());
    }

    @Override
    @PreAuthorize("hasAuthority('REQUEST_CREATE')")
    public RequestAttachmentLimitsResponse getAttachmentLimits() {
        int count = settings.getAsInt(SystemConfigService.MAX_ATTACHMENT_COUNT, 5);
        int sizeMb = settings.getAsInt(SystemConfigService.MAX_ATTACHMENT_SIZE_MB, 10);
        return new RequestAttachmentLimitsResponse(count >= 1 && count <= 20 ? count : 5,
                sizeMb >= 1 && sizeMb <= 100 ? sizeMb : 10);
    }

    private void validateAttachments(List<AttachmentRequest> attachments) {
        if (attachments.isEmpty()) return;
        var limits = getAttachmentLimits();
        if (attachments.size() > limits.maxCount()) {
            throw new BadRequestException("Mỗi yêu cầu được đính kèm tối đa " + limits.maxCount() + " tệp.");
        }
        long maxBytes = limits.maxSizeMb() * 1024L * 1024;
        for (var attachment : attachments) {
            if (attachment == null || attachment.getSize() == null || attachment.getSize() <= 0) {
                throw new BadRequestException("Cần dung lượng hợp lệ cho từng tệp đính kèm.");
            }
            if (attachment.getSize() > maxBytes) {
                throw new BadRequestException("Mỗi tệp đính kèm được tối đa " + limits.maxSizeMb() + " MB.");
            }
        }
    }

    private void validateRoleAllowedType(RequestType type, User requester) {
        if (requester.getRole() == null || requester.getRole().getName() == null) {
            throw new BadRequestException("Requester role is missing");
        }

        String roleName = requester.getRole().getName().toUpperCase();
        boolean allowed = switch (roleName) {
            case "EMPLOYEE" -> type == RequestType.ADVANCE
                    || type == RequestType.EXPENSE
                    || type == RequestType.REIMBURSE;
            case "TEAM_LEADER" -> type == RequestType.PROJECT_TOPUP;
            case "MANAGER" -> type == RequestType.DEPARTMENT_TOPUP;
            default -> false;
        };

        if (!allowed) {
            throw new BadRequestException("Role " + roleName + " is not allowed to create request type " + type);
        }
    }

    /**
     * Links AI receipt extractions to the new request. savedFiles is in the same order as the
     * attachments (FileStorageService.saveAll keeps input order). Never blocks request creation.
     */
    private void linkReceiptExtractions(List<AttachmentRequest> attachments, List<FileStorage> savedFiles,
                                        Request saved, Long userId) {
        if (attachments == null || attachments.isEmpty()) {
            return;
        }
        List<ExtractionAttachmentLinkRequest> links = new java.util.ArrayList<>();
        for (int i = 0; i < attachments.size() && i < savedFiles.size(); i++) {
            Long extractionId = attachments.get(i).getExtractionId();
            links.add(new ExtractionAttachmentLinkRequest(extractionId, savedFiles.get(i).getId()));
        }
        if (!links.isEmpty()) {
            receiptExtractionService.linkToRequest(userId, saved.getId(), saved.getAmount(), links);
        }
    }

    private List<FileStorageRequest> toFileStorageRequests(List<AttachmentRequest> attachments) {
        if (attachments == null || attachments.isEmpty()) {
            return List.of();
        }

        return attachments.stream()
                .map(this::toFileStorageRequest)
                .toList();
    }

    private FileStorageRequest toFileStorageRequest(AttachmentRequest att) {
        FileStorageRequest req = new FileStorageRequest();
        req.setFileName(att.getFileName());
        req.setCloudinaryPublicId(att.getCloudinaryPublicId());
        req.setUrl(att.getUrl());
        req.setFileType(att.getFileType());
        req.setSize(att.getSize());
        return req;
    }

    private String resolveDepartmentCode(User requester) {
        if (requester.getDepartment() == null || requester.getDepartment().getCode() == null
                || requester.getDepartment().getCode().isBlank()) {
            throw new BadRequestException("Requester department code is missing");
        }
        return requester.getDepartment().getCode();
    }

    private Long getManagerDepartmentId(Long managerId) {
        User manager = userService.getUserById(managerId);
        if (manager.getDepartment() == null || manager.getDepartment().getId() == null) {
            throw new BadRequestException("Manager must belong to a department");
        }
        return manager.getDepartment().getId();
    }

    private void requireNotNull(Object value, String message) {
        if (value == null) {
            throw new BadRequestException(message);
        }
    }

    private void requireNull(Object value, String message) {
        if (value != null) {
            throw new BadRequestException(message);
        }
    }

    /** Lock project before checking all commitments; advances are not expenses. */
    private void validateFinancialRequest(Request request, BigDecimal amount, boolean requireActive) {
        if (amount == null || amount.signum() <= 0) throw new BadRequestException("Số tiền phải lớn hơn 0");
        if (request.getType() == RequestType.PROJECT_TOPUP) {
            if (request.getProject() == null) throw new BadRequestException("Cần chọn dự án");
            var project = projectQueryService.lockFinancialProject(request.getProject().getId());
            boolean leader = projectMemberRepository.findByProject_IdAndProjectRole(project.getId(), ProjectRole.LEADER)
                    .stream().anyMatch(member -> member.getUser().getId().equals(request.getRequester().getId()));
            if (!leader || project.getStatus() != com.mkwang.backend.modules.project.entity.ProjectStatus.ACTIVE)
                throw new BadRequestException("Chỉ trưởng nhóm của dự án đang hoạt động được yêu cầu cấp quỹ");
            return;
        }
        if (request.getType() == RequestType.DEPARTMENT_TOPUP && request.getRequester().getDepartment() == null)
            throw new BadRequestException("Người yêu cầu chưa được gán phòng ban");
        if (!FLOW1_TYPES.contains(request.getType())) return;
        userService.lockFinancialScope(request.getRequester().getId());
        if (amount == null || amount.signum() <= 0) throw new BadRequestException("Số tiền phải lớn hơn 0");
        if (request.getProject() == null || request.getPhase() == null || request.getCategory() == null) {
            throw new BadRequestException("Hồ sơ thiếu dự án, giai đoạn hoặc danh mục; cần bổ sung trước khi xử lý");
        }
        Long projectId = request.getProject().getId();
        Long phaseId = request.getPhase().getId();
        Long categoryId = request.getCategory().getId();
        Project project = projectQueryService.lockFinancialProject(projectId);
        projectQueryService.validateFinancialScope(projectId, phaseId, categoryId, request.getRequester().getId(),
                requireActive && request.getType() != RequestType.REIMBURSE);
        boolean settlement = request.getType() == RequestType.REIMBURSE;
        if (settlement) {
            if (request.getAdvanceBalance() == null) {
                throw new BadRequestException("Hồ sơ quyết toán thiếu khoản tạm ứng gốc.");
            }
            AdvanceBalance balance = advanceBalanceRepository.findByIdForUpdate(request.getAdvanceBalance().getId())
                    .orElseThrow(() -> new ResourceNotFoundException("AdvanceBalance not found"));
            // The request graph may already contain an advance read before acquiring its lock.
            entityManager.refresh(balance);
            Request original = balance.getAdvanceRequest();
            if (!balance.getUser().getId().equals(request.getRequester().getId())
                    || original.getProject() == null || !original.getProject().getId().equals(projectId)
                    || original.getPhase() == null || !original.getPhase().getId().equals(phaseId)
                    || original.getCategory() == null || !original.getCategory().getId().equals(categoryId)) {
                throw new BadRequestException("Quyết toán phải đúng nhân viên, dự án, giai đoạn và danh mục của tạm ứng gốc");
            }
            if (balance.isSettled()) throw new AdvanceBalanceAlreadySettledException(balance.getId());
            if (request.isFullAdvanceSettlementRequired()
                    && (request.getAmount().compareTo(balance.getRemainingAmount()) != 0
                    || amount.compareTo(balance.getRemainingAmount()) != 0)) {
                throw new BadRequestException("Quyết toán dưới 1.000 đồng phải bằng toàn bộ số dư hiện tại của khoản tạm ứng.");
            }
            if (amount.compareTo(balance.getRemainingAmount()) > 0) throw new BadRequestException("Quyết toán vượt số tạm ứng còn lại");
        }
        BigDecimal categoryRemaining = categoryBudgetService.getRemainingBudget(phaseId, categoryId);
        BigDecimal phaseRemaining = request.getPhase().getRemainingBudget();
        BigDecimal projectRemaining = com.mkwang.backend.modules.project.service.ProjectFinancialGuard.projectLimitRemaining(project);
        if (amount.compareTo(categoryRemaining) > 0 || amount.compareTo(phaseRemaining) > 0 || amount.compareTo(projectRemaining) > 0) {
            throw new BadRequestException("Số tiền vượt ngân sách còn lại của dự án, giai đoạn hoặc danh mục");
        }
        BigDecimal projectExposure = BigDecimal.ZERO, phaseExposure = BigDecimal.ZERO, categoryExposure = BigDecimal.ZERO;
        for (var row : requestExposure.get(projectId, request.getId())) {
            BigDecimal used = row.committed().add(row.openAdvance());
            projectExposure = projectExposure.add(used);
            if (phaseId.equals(row.phaseId())) {
                phaseExposure = phaseExposure.add(used);
                if (categoryId.equals(row.categoryId())) categoryExposure = categoryExposure.add(used);
            }
        }
        BigDecimal additional = settlement ? BigDecimal.ZERO : amount;
        if (projectExposure.add(additional).compareTo(projectRemaining) > 0
                || phaseExposure.add(additional).compareTo(phaseRemaining) > 0
                || categoryExposure.add(additional).compareTo(categoryRemaining) > 0) {
            throw new BadRequestException("Ngân sách đã được cam kết hoặc đang nằm ở tạm ứng chưa quyết toán");
        }
    }

    private void lockRequest(Long id) {
        requestRepository.findByIdForUpdate(id)
                .orElseThrow(() -> new ResourceNotFoundException("Request", "id", id));
    }

    private void notify(User recipient, String type, String title, String message, Long refId) {
        NotificationEvent event = new NotificationEvent(recipient.getId(), recipient.getEmail(), type, title, message, refId, "REQUEST");
        com.mkwang.backend.common.utils.AfterCommit.run(() -> notificationPublisher.publish(event));
    }

    private void notifyAll(List<User> recipients, String type, String title, String message, Long refId) {
        for (User r : recipients) {
            notify(r, type, title, message, refId);
        }
    }

    private BigDecimal getDepartmentWalletAvailableBalance(Request request) {
        if (request.getRequester() == null || request.getRequester().getDepartment() == null) {
            return BigDecimal.ZERO;
        }

        Long departmentId = request.getRequester().getDepartment().getId();
        if (departmentId == null) {
            return BigDecimal.ZERO;
        }

        return walletService.getWallet(WalletOwnerType.DEPARTMENT, departmentId).getAvailableBalance();
    }

    private static String formatAmount(BigDecimal amount) {
        return String.format(Locale.US, "%,.0f", amount);
    }

    // ── Dashboard aggregates ──────────────────────────────────────────

    @Override
    @Transactional(readOnly = true)
    public long countPendingDisbursements() {
        return requestRepository.countPendingDisbursements();
    }

    @Override
    @Transactional(readOnly = true)
    public long countDeptPendingProjectTopup(Long deptId) {
        return requestRepository.countPendingProjectTopupByDeptId(deptId);
    }

    @Override
    @Transactional(readOnly = true)
    public java.math.BigDecimal sumDeptOutstandingAdvanceDebt(Long deptId) {
        return advanceBalanceRepository.sumOutstandingByDeptId(deptId);
    }

    @Override
    @Transactional(readOnly = true)
    public long countDeptEmployeesWithDebt(Long deptId) {
        return advanceBalanceRepository.countEmployeesWithDebtByDeptId(deptId);
    }

    @Override
    @Transactional(readOnly = true)
    public RequestRepository.PendingDepartmentTopupTotals getPendingDeptTopupTotals() {
        return requestRepository.getPendingDeptTopupTotals();
    }

    @Override
    @Transactional(readOnly = true)
    public java.math.BigDecimal sumMonthlyApprovedDeptTopup(int year, int month) {
        return requestRepository.sumMonthlyApprovedDeptTopup(year, month);
    }

    @Override
    @Transactional(readOnly = true)
    public long countMonthlyRejectedDeptTopup(int year, int month) {
        return requestRepository.countMonthlyRejectedDeptTopup(year, month);
    }

    @Override
    @Transactional(readOnly = true)
    public List<com.mkwang.backend.modules.request.dto.response.CfoDeptTopupItemResponse> getRecentDeptTopups(int limit) {
        Pageable pageable = PageRequest.of(0, limit, Sort.by(Sort.Direction.DESC, "createdAt"));
        return requestRepository.findRecentDeptTopup(pageable).stream()
                .map(r -> new com.mkwang.backend.modules.request.dto.response.CfoDeptTopupItemResponse(
                        r.getId(),
                        r.getRequestCode(),
                        r.getRequester() != null && r.getRequester().getDepartment() != null
                                ? r.getRequester().getDepartment().getName() : null,
                        r.getAmount(),
                        r.getStatus(),
                        r.getCreatedAt()
                ))
                .toList();
    }

    @Override
    public java.math.BigDecimal getTotalOutstandingDebt(Long userId) {
        return advanceBalanceRepository.sumRemainingByUserId(userId);
    }

    @Override
    public List<AdvanceSettlementAllocationResponse> applyPayrollDeduction(Long userId, java.math.BigDecimal amount) {
        List<com.mkwang.backend.modules.request.entity.AdvanceBalance> advances =
                advanceBalanceRepository.findUnsettledByUserIdForUpdate(userId);
        java.math.BigDecimal remaining = amount;
        List<AdvanceSettlementAllocationResponse> allocations = new java.util.ArrayList<>();
        for (com.mkwang.backend.modules.request.entity.AdvanceBalance advance : advances) {
            if (remaining.compareTo(java.math.BigDecimal.ZERO) <= 0) break;
            java.math.BigDecimal deduct = remaining.min(advance.getRemainingAmount());
            advance.applyPayrollOffset(deduct);
            allocations.add(new AdvanceSettlementAllocationResponse(advance.getId(), deduct));
            remaining = remaining.subtract(deduct);
        }
        if (remaining.compareTo(java.math.BigDecimal.ZERO) > 0) {
            throw new BadRequestException("Payroll advance deduction exceeds the employee's current outstanding balances");
        }
        return allocations;
    }
}

