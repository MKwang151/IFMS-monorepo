package com.mkwang.backend.modules.project.service;

import com.mkwang.backend.common.exception.ForbiddenException;

import com.mkwang.backend.common.dto.PageResponse;
import com.mkwang.backend.common.exception.BadRequestException;
import com.mkwang.backend.common.exception.ResourceNotFoundException;
import com.mkwang.backend.common.utils.businesscodegenerator.BusinessCodeGenerator;
import com.mkwang.backend.common.utils.businesscodegenerator.BusinessCodeType;
import com.mkwang.backend.modules.project.dto.request.AddProjectMemberRequest;
import com.mkwang.backend.modules.project.dto.request.CreatePhaseRequest;
import com.mkwang.backend.modules.project.dto.request.UpdatePhaseRequest;
import com.mkwang.backend.modules.project.dto.request.UpdateProjectMemberRequest;
import com.mkwang.backend.modules.project.dto.response.AvailableMemberResponse;
import com.mkwang.backend.modules.project.dto.response.MemberProjectInfoResponse;
import com.mkwang.backend.modules.project.dto.response.MemberRecentRequestResponse;
import com.mkwang.backend.modules.project.dto.response.PhaseDetailResponse;
import com.mkwang.backend.modules.project.dto.response.ProjectDetailResponse;
import com.mkwang.backend.modules.project.dto.response.ProjectMemberResponse;
import com.mkwang.backend.modules.project.dto.response.ProjectPhaseResponse;
import com.mkwang.backend.modules.project.dto.response.ProjectSummaryResponse;
import com.mkwang.backend.modules.project.dto.response.TeamMemberDetailResponse;
import com.mkwang.backend.modules.project.dto.response.TeamMemberSummaryResponse;
import com.mkwang.backend.modules.project.entity.PhaseStatus;
import com.mkwang.backend.modules.project.entity.Project;
import com.mkwang.backend.modules.project.entity.ProjectMember;
import com.mkwang.backend.modules.project.entity.ProjectMemberId;
import com.mkwang.backend.modules.project.entity.ProjectPhase;
import com.mkwang.backend.modules.project.entity.ProjectRole;
import com.mkwang.backend.modules.project.entity.ProjectStatus;
import com.mkwang.backend.modules.project.repository.ProjectMemberRepository;
import com.mkwang.backend.modules.project.repository.ProjectMemberSpecification;
import com.mkwang.backend.modules.project.repository.PhaseCategoryBudgetRepository;
import com.mkwang.backend.modules.project.repository.ProjectPhaseRepository;
import com.mkwang.backend.modules.project.repository.ProjectRepository;
import com.mkwang.backend.modules.profile.entity.UserProfile;
import com.mkwang.backend.modules.request.entity.Request;
import com.mkwang.backend.modules.request.repository.RequestRepository;
import com.mkwang.backend.modules.request.repository.AdvanceBalanceRepository;
import com.mkwang.backend.modules.user.entity.User;
import com.mkwang.backend.modules.user.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Service
@RequiredArgsConstructor
public class TeamLeaderProjectServiceImpl implements TeamLeaderProjectService {

    private final ProjectRepository projectRepository;
    private final ProjectFinancialGuard financialGuard;
    private final ProjectPhaseRepository projectPhaseRepository;
    private final PhaseCategoryBudgetRepository phaseCategoryBudgetRepository;
    private final ProjectMemberRepository projectMemberRepository;
    private final UserRepository userRepository;
    private final BusinessCodeGenerator businessCodeGenerator;
    private final RequestRepository requestRepository;
    private final AdvanceBalanceRepository advanceBalanceRepository;

    // ─────────────────────────────────────────────────────────────────
    // GET /team-leader/projects
    // ─────────────────────────────────────────────────────────────────

    @Override
    @Transactional(readOnly = true)
    @PreAuthorize("hasAuthority('PROJECT_VIEW_ACTIVE')")
    public PageResponse<ProjectSummaryResponse> getLeaderProjects(
            User currentUser, ProjectStatus status, String search, int page, int limit) {

        String searchLike = (search == null || search.isBlank()) ? "%" : "%" + search.toLowerCase() + "%";
        List<Project> allProjects = projectRepository.findLeaderProjects(
                currentUser.getId(), status, searchLike);

        int total = allProjects.size();
        int fromIndex = Math.max(0, (page - 1) * limit);
        int toIndex = Math.min(fromIndex + limit, total);

        List<Project> pageProjects = allProjects.subList(fromIndex, toIndex);
        Map<Long, BigDecimal> spentByProject = loadProjectCategorySpent(pageProjects.stream().map(Project::getId).toList());

        List<ProjectSummaryResponse> items = pageProjects.stream()
                .map(p -> {
                    int memberCount = projectRepository.countMembersByProjectId(p.getId());
                    String currentPhaseName = p.getCurrentPhase() != null ? p.getCurrentPhase().getName() : null;
                    Long currentPhaseId = p.getCurrentPhase() != null ? p.getCurrentPhase().getId() : null;
                    BigDecimal totalSpent = resolveTotalSpent(p, spentByProject.get(p.getId()));
                    return new ProjectSummaryResponse(
                            p.getId(),
                            p.getProjectCode(),
                            p.getName(),
                            p.getStatus().name(),
                            p.getTotalBudget(),
                            resolveAvailableBudget(p, totalSpent),
                            totalSpent,
                            memberCount,
                            currentPhaseId,
                            currentPhaseName,
                            null,
                            null,
                            p.getCreatedAt()
                    );
                })
                .toList();

        int totalPages = (int) Math.ceil((double) total / limit);
        return PageResponse.<ProjectSummaryResponse>builder()
                .items(items)
                .total(total)
                .page(page)
                .size(limit)
                .totalPages(totalPages)
                .build();
    }

    // ─────────────────────────────────────────────────────────────────
    // GET /team-leader/projects/:id
    // ─────────────────────────────────────────────────────────────────

    @Override
    @Transactional(readOnly = true)
    @PreAuthorize("hasAuthority('PROJECT_VIEW_ACTIVE')")
    public ProjectDetailResponse getLeaderProjectDetail(User currentUser, Long projectId) {
        Project project = getProjectOrThrow(projectId);
        assertLeaderOf(currentUser.getId(), projectId);

        List<ProjectPhase> projectPhases = projectPhaseRepository.findByProject_IdOrderByCreatedAtAsc(projectId);
        Map<Long, BigDecimal> spentByPhase = loadPhaseCategorySpent(projectPhases.stream().map(ProjectPhase::getId).toList());

        List<PhaseDetailResponse> phases = projectPhases.stream()
                .map(ph -> new PhaseDetailResponse(
                        ph.getId(),
                        ph.getPhaseCode(),
                        ph.getName(),
                        ph.getBudgetLimit(),
                        resolvePhaseSpent(ph.getCurrentSpent(), spentByPhase.get(ph.getId())),
                        ph.getStatus().name(),
                        ph.getStartDate(),
                        ph.getEndDate()
                ))
                .toList();

        List<ProjectMemberResponse> members = projectMemberRepository
                .findMembersWithProfileByProjectId(projectId).stream()
                .map(pm -> toMemberResponse(pm))
                .toList();

        Long currentPhaseId = project.getCurrentPhase() != null ? project.getCurrentPhase().getId() : null;
        BigDecimal totalSpent = resolveTotalSpent(
                project,
                phaseCategoryBudgetRepository.sumCurrentSpentByProjectId(projectId));

        return new ProjectDetailResponse(
                project.getId(),
                project.getProjectCode(),
                project.getName(),
                project.getDescription(),
                project.getStatus().name(),
                project.getTotalBudget(),
                resolveAvailableBudget(project, totalSpent),
                totalSpent,
                project.getDepartment() != null ? project.getDepartment().getId() : null,
                project.getDepartment() != null ? project.getDepartment().getName() : null,
                project.getManager() != null ? project.getManager().getId() : null,
                currentPhaseId,
                phases,
                members,
                project.getCreatedAt(),
                project.getUpdatedAt()
        );
    }

    // ─────────────────────────────────────────────────────────────────
    // POST /team-leader/projects/:id/members
    // ─────────────────────────────────────────────────────────────────

    @Override
    @Transactional
    @PreAuthorize("hasAuthority('PROJECT_MEMBER_MANAGE')")
    public ProjectMemberResponse addMember(User currentUser, Long projectId, AddProjectMemberRequest request) {
        projectRepository.findByIdForUpdate(projectId).orElseThrow(() -> new ResourceNotFoundException("Project", "id", projectId));
        Project project = getProjectOrThrow(projectId);
        assertLeaderOf(currentUser.getId(), projectId);

        User newUser = userRepository.findById(request.userId())
                .orElseThrow(() -> new ResourceNotFoundException("User", "id", request.userId()));

        // Must be ACTIVE
        if (!newUser.isActive()) {
            throw new BadRequestException("User is not active");
        }

        // Must belong to same department
        Long projectDeptId = project.getDepartment() != null ? project.getDepartment().getId() : null;
        Long userDeptId = newUser.getDepartment() != null ? newUser.getDepartment().getId() : null;
        if (projectDeptId == null || !projectDeptId.equals(userDeptId)) {
            throw new BadRequestException("User must belong to the same department as the project");
        }

        // Must not already be a member
        if (projectMemberRepository.existsByProject_IdAndUser_Id(projectId, request.userId())) {
            throw new BadRequestException("User is already a member of this project");
        }

        ProjectMember member = ProjectMember.builder()
                .id(new ProjectMemberId(projectId, request.userId()))
                .project(project)
                .user(newUser)
                .projectRole(ProjectRole.MEMBER)
                .position(request.position())
                .build();

        projectMemberRepository.save(member);
        return toMemberResponse(member);
    }

    // ─────────────────────────────────────────────────────────────────
    // PUT /team-leader/projects/:id/members/:userId
    // ─────────────────────────────────────────────────────────────────

    @Override
    @Transactional
    @PreAuthorize("hasAuthority('PROJECT_MEMBER_MANAGE')")
    public ProjectMemberResponse updateMember(User currentUser, Long projectId, Long userId, UpdateProjectMemberRequest request) {
        projectRepository.findByIdForUpdate(projectId).orElseThrow(() -> new ResourceNotFoundException("Project", "id", projectId));
        getProjectOrThrow(projectId);
        assertLeaderOf(currentUser.getId(), projectId);

        ProjectMember member = projectMemberRepository.findByProject_IdAndUser_Id(projectId, userId)
                .orElseThrow(() -> new ResourceNotFoundException("ProjectMember", "userId", userId));

        member.setPosition(request.position());
        projectMemberRepository.save(member);
        return toMemberResponse(member);
    }

    // ─────────────────────────────────────────────────────────────────
    // DELETE /team-leader/projects/:id/members/:userId
    // ─────────────────────────────────────────────────────────────────

    @Override
    @Transactional
    @PreAuthorize("hasAuthority('PROJECT_MEMBER_MANAGE')")
    public void removeMember(User currentUser, Long projectId, Long userId) {
        projectRepository.findByIdForUpdate(projectId).orElseThrow(() -> new ResourceNotFoundException("Project", "id", projectId));
        getProjectOrThrow(projectId);
        assertLeaderOf(currentUser.getId(), projectId);

        // Cannot remove yourself (the leader)
        if (currentUser.getId().equals(userId)) {
            throw new BadRequestException("Team Leader cannot remove themselves from the project");
        }

        ProjectMember member = projectMemberRepository.findByProject_IdAndUser_Id(projectId, userId)
                .orElseThrow(() -> new ResourceNotFoundException("ProjectMember", "userId", userId));

        // Cannot remove if member has pending requests in this project
        List<Long> singleProjectList = List.of(projectId);
        if (projectMemberRepository.hasPendingRequestsInProjects(userId, singleProjectList)) {
            throw new BadRequestException("Cannot remove member with pending requests in this project");
        }

        // Cannot remove if member still has an unsettled advance from this project — removing them
        // would make that debt disappear from every TL-facing debt view (getTeamMembers/getTeamMemberDetail
        // only scan current ProjectMember rows), even though the AdvanceBalance row still exists.
        List<Object[]> outstanding = advanceBalanceRepository.sumRemainingByUserIdsAndProjectIds(
                List.of(userId), singleProjectList);
        if (!outstanding.isEmpty() && ((BigDecimal) outstanding.get(0)[1]).signum() > 0) {
            throw new BadRequestException("Cannot remove member with an unsettled advance in this project");
        }

        projectMemberRepository.delete(member);
    }

    // ─────────────────────────────────────────────────────────────────
    // GET /team-leader/projects/:id/available-members
    // ─────────────────────────────────────────────────────────────────

    @Override
    @Transactional(readOnly = true)
    @PreAuthorize("hasAuthority('PROJECT_MEMBER_MANAGE')")
    public List<AvailableMemberResponse> getAvailableMembers(User currentUser, Long projectId, String search) {
        Project project = getProjectOrThrow(projectId);
        assertLeaderOf(currentUser.getId(), projectId);

        Long departmentId = project.getDepartment() != null ? project.getDepartment().getId() : null;
        if (departmentId == null) {
            throw new BadRequestException("Project has no department assigned");
        }

        String searchLike = (search == null || search.isBlank()) ? "%" : "%" + search.toLowerCase() + "%";

        return projectMemberRepository.findAvailableUsersForProject(departmentId, projectId, searchLike)
                .stream()
                .map(user -> {
                    UserProfile profile = user.getProfile();
                    String avatar = (profile != null && profile.getAvatarFile() != null)
                            ? profile.getAvatarFile().getUrl() : null;
                    String employeeCode = profile != null ? profile.getEmployeeCode() : null;
                    String jobTitle = profile != null ? profile.getJobTitle() : null;
                    return new AvailableMemberResponse(
                            user.getId(),
                            user.getFullName(),
                            employeeCode,
                            avatar,
                            user.getEmail(),
                            jobTitle
                    );
                })
                .toList();
    }

    // ─────────────────────────────────────────────────────────────────
    // POST /team-leader/projects/:id/phases
    // ─────────────────────────────────────────────────────────────────

    @Override
    @Transactional
    @PreAuthorize("hasAuthority('PROJECT_PHASE_MANAGE')")
    public ProjectPhaseResponse createPhase(User currentUser, Long projectId, CreatePhaseRequest request) {
        projectRepository.findByIdForUpdate(projectId).orElseThrow(() -> new ResourceNotFoundException("Project", "id", projectId));
        Project project = getProjectOrThrow(projectId);
        assertLeaderOf(currentUser.getId(), projectId);

        // Validate: sum of existing phase budgets + new budget <= project.availableBudget
        BigDecimal existingPhaseBudgetTotal = projectPhaseRepository
                .findByProject_IdOrderByCreatedAtAsc(projectId).stream()
                .map(ProjectPhase::getBudgetLimit)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        BigDecimal newTotal = existingPhaseBudgetTotal.add(request.budgetLimit());
        if (newTotal.compareTo(project.getTotalBudget()) > 0) {
            throw new BadRequestException(
                    "Total phase budget (" + newTotal + ") would exceed project available budget ("
                            + project.getTotalBudget() + ")"
            );
        }

        assertDateRange(request.startDate(), request.endDate());

        String phaseCode = businessCodeGenerator.generate(BusinessCodeType.PHASE, request.name());

        boolean shouldBecomeCurrent = project.getCurrentPhase() == null;

        ProjectPhase phase = ProjectPhase.builder()
                .phaseCode(phaseCode)
                .project(project)
                .name(request.name())
                .budgetLimit(request.budgetLimit())
                .currentSpent(BigDecimal.ZERO)
                .status(shouldBecomeCurrent ? PhaseStatus.ACTIVE : PhaseStatus.PLANNED)
                .startDate(request.startDate())
                .endDate(request.endDate())
                .build();

        ProjectPhase saved = projectPhaseRepository.save(phase);
        if (shouldBecomeCurrent) {
            project.setCurrentPhase(saved);
            projectRepository.save(project);
        }
        return toPhaseResponse(saved);
    }

    // ─────────────────────────────────────────────────────────────────
    // PUT /team-leader/projects/:id/phases/:phaseId
    // ─────────────────────────────────────────────────────────────────

    @Override
    @Transactional
    @PreAuthorize("hasAuthority('PROJECT_PHASE_MANAGE')")
    public ProjectPhaseResponse updatePhase(User currentUser, Long projectId, Long phaseId, UpdatePhaseRequest request) {
        projectRepository.findByIdForUpdate(projectId).orElseThrow(() -> new ResourceNotFoundException("Project", "id", projectId));
        Project project = getProjectOrThrow(projectId);
        assertLeaderOf(currentUser.getId(), projectId);

        ProjectPhase phase = projectPhaseRepository.findById(phaseId)
                .orElseThrow(() -> new ResourceNotFoundException("ProjectPhase", "id", phaseId));

        if (!phase.getProject().getId().equals(projectId)) {
            throw new BadRequestException("Phase does not belong to this project");
        }

        if (request.name() != null && !request.name().isBlank()) {
            phase.setName(request.name());
        }

        if (request.budgetLimit() != null) {
            financialGuard.assertLimit(projectId, phaseId, null, phase.getCurrentSpent(), request.budgetLimit());
            // Validate budget change
            if (request.budgetLimit().compareTo(phase.getCurrentSpent()) < 0) {
                throw new BadRequestException(
                        "New budgetLimit (" + request.budgetLimit() + ") cannot be less than currentSpent ("
                                + phase.getCurrentSpent() + ")"
                );
            }

            BigDecimal currentProjectPhaseLimits = projectPhaseRepository
                    .findByProject_IdOrderByCreatedAtAsc(projectId).stream()
                    .map(ProjectPhase::getBudgetLimit)
                    .reduce(BigDecimal.ZERO, BigDecimal::add);
            BigDecimal projectedProjectPhaseLimits = currentProjectPhaseLimits
                    .subtract(phase.getBudgetLimit()).add(request.budgetLimit());
            if (projectedProjectPhaseLimits.compareTo(project.getTotalBudget()) > 0) {
                throw new BadRequestException(
                        "Tổng hạn mức các giai đoạn sau cập nhật (" + projectedProjectPhaseLimits
                                + ") vượt ngân sách kế hoạch của dự án (" + project.getTotalBudget() + ")"
                );
            }

            BigDecimal categoryLimitTotal = phaseCategoryBudgetRepository.sumBudgetLimitByPhaseId(phaseId);
            if (categoryLimitTotal.compareTo(request.budgetLimit()) > 0) {
                throw new BadRequestException(
                        "Hạn mức giai đoạn không thể thấp hơn tổng hạn mức danh mục (" + categoryLimitTotal + ")"
                );
            }

            phase.setBudgetLimit(request.budgetLimit());
        }

        if (request.endDate() != null) {
            assertDateRange(phase.getStartDate(), request.endDate());
            phase.setEndDate(request.endDate());
        }

        if (request.status() != null) {
            PhaseStatus nextStatus = request.status();
            ProjectPhase currentPhase = project.getCurrentPhase();

            if (nextStatus == PhaseStatus.ACTIVE) {
                if (currentPhase != null && !currentPhase.getId().equals(phase.getId())) {
                    currentPhase.setStatus(PhaseStatus.CLOSED);
                    currentPhase.setEndDate(LocalDate.now(ZoneId.of("Asia/Ho_Chi_Minh")));
                    projectPhaseRepository.save(currentPhase);
                }
                project.setCurrentPhase(phase);
                projectRepository.save(project);
            } else if (currentPhase != null && currentPhase.getId().equals(phase.getId())) {
                project.setCurrentPhase(null);
                projectRepository.save(project);
            }

            phase.setStatus(nextStatus);
        }

        ProjectPhase saved = projectPhaseRepository.save(phase);
        return toPhaseResponse(saved);
    }

    // ─────────────────────────────────────────────────────────────────
    // GET /team-leader/team-members
    // ─────────────────────────────────────────────────────────────────

    @Override
    @Transactional(readOnly = true)
    @PreAuthorize("hasAuthority('PROJECT_VIEW_ACTIVE')")
    public PageResponse<TeamMemberSummaryResponse> getTeamMembers(
            User currentUser, Long projectId, String search, int page, int limit) {

        // 1. Determine TL's project scope
        List<Long> leaderProjectIds = projectMemberRepository.findProjectIdsByLeader(currentUser.getId());
        if (leaderProjectIds.isEmpty()) {
            return PageResponse.<TeamMemberSummaryResponse>builder()
                    .items(List.of()).total(0).page(page).size(limit).totalPages(0).build();
        }

        // 2. Validate optional projectId filter — must be within TL scope
        if (projectId != null && !leaderProjectIds.contains(projectId)) {
            return PageResponse.<TeamMemberSummaryResponse>builder()
                    .items(List.of()).total(0).page(page).size(limit).totalPages(0).build();
        }

        // 3. Build Specification — DB-level filtering per CLAUDE.md convention
        Specification<ProjectMember> spec = ProjectMemberSpecification.filter(
                leaderProjectIds, projectId, search, currentUser.getId());

        // 4. Fetch matching members from DB (no pagination yet — dedup required first)
        //    We use findAll(spec) without pageable because deduplication by userId
        //    across multiple projects must happen before slicing.
        List<ProjectMember> matchedMembers = projectMemberRepository.findAll(spec);

        // 5. Deduplicate by userId, keeping all their project memberships
        Map<Long, List<ProjectMember>> byUser = new LinkedHashMap<>();
        for (ProjectMember pm : matchedMembers) {
            byUser.computeIfAbsent(pm.getUser().getId(), k -> new ArrayList<>()).add(pm);
        }

        // 6. Apply in-memory pagination on the deduplicated user list
        List<Long> allUserIds = new ArrayList<>(byUser.keySet());
        int total = allUserIds.size();
        int fromIndex = Math.max(0, (page - 1) * limit);
        int toIndex = Math.min(fromIndex + limit, total);
        List<Long> pageUserIds = allUserIds.subList(fromIndex, toIndex);

        // 7. Determine scope for pending-count query (narrow if projectId filter applied)
        List<Long> pendingScope = (projectId != null) ? List.of(projectId) : leaderProjectIds;
        Map<Long, BigDecimal> debtBalanceByUserId = loadDebtBalances(pageUserIds, pendingScope);

        // 8. Enrich each user: load profile data (already in session from spec query),
        //    fetch wallet lockedBalance, and count pending requests
        List<TeamMemberSummaryResponse> items = pageUserIds.stream()
                .map(uid -> {
                    List<ProjectMember> memberships = byUser.get(uid);
                    // Profile is already loaded via the spec join (or lazy within same transaction)
                    User u = memberships.get(0).getUser();
                    UserProfile up = u.getProfile();

                    BigDecimal debtBalance = debtBalanceByUserId.getOrDefault(uid, BigDecimal.ZERO);

                    int pendingCount = requestRepository
                            .countPendingForMemberInProjects(uid, pendingScope);

                    List<MemberProjectInfoResponse> projects = memberships.stream()
                            .map(pm -> new MemberProjectInfoResponse(
                                    pm.getProject().getId(),
                                    pm.getProject().getProjectCode(),
                                    pm.getProject().getName(),
                                    pm.getPosition(),
                                    null  // omitted in list view
                            ))
                            .toList();

                    return new TeamMemberSummaryResponse(
                            u.getId(),
                            u.getFullName(),
                            u.getEmail(),
                            up != null ? up.getEmployeeCode() : null,
                            (up != null && up.getAvatarFile() != null) ? up.getAvatarFile().getUrl() : null,
                            up != null ? up.getJobTitle() : null,
                            u.getStatus().name(),
                            debtBalance,
                            pendingCount,
                            projects
                    );
                })
                .toList();

        int totalPages = (int) Math.ceil((double) total / limit);
        return PageResponse.<TeamMemberSummaryResponse>builder()
                .items(items).total(total).page(page).size(limit).totalPages(totalPages).build();
    }

    // ─────────────────────────────────────────────────────────────────
    // GET /team-leader/team-members/:userId
    // ─────────────────────────────────────────────────────────────────

    @Override
    @Transactional(readOnly = true)
    @PreAuthorize("hasAuthority('PROJECT_VIEW_ACTIVE')")
    public TeamMemberDetailResponse getTeamMemberDetail(User currentUser, Long userId) {
        List<Long> leaderProjectIds = projectMemberRepository.findProjectIdsByLeader(currentUser.getId());
        if (leaderProjectIds.isEmpty()) {
            throw new ResourceNotFoundException("TeamMember", "userId", userId);
        }

        // Verify this user is actually a member of at least one of TL's projects
        List<Long> memberProjectIds = projectMemberRepository.findMemberProjectIds(userId, leaderProjectIds);
        if (memberProjectIds.isEmpty()) {
            throw new ResourceNotFoundException("TeamMember", "userId", userId);
        }

        User member = userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User", "id", userId));
        UserProfile profile = member.getProfile();

        BigDecimal debtBalance = loadDebtBalances(List.of(userId), memberProjectIds)
                .getOrDefault(userId, BigDecimal.ZERO);

        int pendingCount = requestRepository.countPendingForMemberInProjects(userId, leaderProjectIds);

        // Build projects across ALL leader's projects for this member (with joinedAt)
        List<MemberProjectInfoResponse> allProjects = new ArrayList<>();
        for (Long pid : memberProjectIds) {
            projectMemberRepository.findWithProjectByProjectIdAndUserId(pid, userId).ifPresent(pm ->
                    allProjects.add(new MemberProjectInfoResponse(
                            pm.getProject().getId(),
                            pm.getProject().getProjectCode(),
                            pm.getProject().getName(),
                            pm.getPosition(),
                            pm.getJoinedAt()
                    ))
            );
        }

        // Recent requests: top 10
        List<Request> recentReqs = requestRepository.findTop10RecentByRequesterInProjects(
                userId, leaderProjectIds, PageRequest.of(0, 10));

        List<MemberRecentRequestResponse> recentRequests = recentReqs.stream()
                .map(r -> new MemberRecentRequestResponse(
                        r.getId(),
                        r.getRequestCode(),
                        r.getType().name(),
                        r.getAmount(),
                        r.getStatus().name(),
                        r.getProject() != null ? r.getProject().getProjectCode() : null,
                        r.getCategory() != null ? r.getCategory().getName() : null,
                        r.getCreatedAt()
                ))
                .toList();

        return new TeamMemberDetailResponse(
                member.getId(),
                member.getFullName(),
                member.getEmail(),
                profile != null ? profile.getEmployeeCode() : null,
                (profile != null && profile.getAvatarFile() != null) ? profile.getAvatarFile().getUrl() : null,
                profile != null ? profile.getJobTitle() : null,
                profile != null ? profile.getPhoneNumber() : null,
                member.getStatus().name(),
                debtBalance,
                pendingCount,
                allProjects,
                recentRequests
        );
    }

    // ─────────────────────────────────────────────────────────────────
    // Private helpers
    // ─────────────────────────────────────────────────────────────────

    private Map<Long, BigDecimal> loadProjectCategorySpent(List<Long> projectIds) {
        if (projectIds.isEmpty()) {
            return Map.of();
        }

        Map<Long, BigDecimal> spentByProject = new HashMap<>();
        for (Object[] row : phaseCategoryBudgetRepository.sumCurrentSpentByProjectIds(projectIds)) {
            spentByProject.put(((Number) row[0]).longValue(), coalesce((BigDecimal) row[1]));
        }
        return spentByProject;
    }

    private Map<Long, BigDecimal> loadPhaseCategorySpent(List<Long> phaseIds) {
        if (phaseIds.isEmpty()) {
            return Map.of();
        }

        Map<Long, BigDecimal> spentByPhase = new HashMap<>();
        for (Object[] row : phaseCategoryBudgetRepository.sumCurrentSpentByPhaseIds(phaseIds)) {
            spentByPhase.put(((Number) row[0]).longValue(), coalesce((BigDecimal) row[1]));
        }
        return spentByPhase;
    }

    private BigDecimal resolveTotalSpent(Project project, BigDecimal categorySpent) {
        return coalesce(project.getTotalSpent()).max(coalesce(categorySpent));
    }

    private BigDecimal resolvePhaseSpent(BigDecimal phaseSpent, BigDecimal categorySpent) {
        return coalesce(phaseSpent).max(coalesce(categorySpent));
    }

    private BigDecimal resolveAvailableBudget(Project project, BigDecimal totalSpent) {
        BigDecimal fundedBudget = coalesce(project.getAvailableBudget()).add(coalesce(project.getTotalSpent()));
        BigDecimal availableBudget = fundedBudget.subtract(coalesce(totalSpent));
        return availableBudget.max(BigDecimal.ZERO);
    }

    private Map<Long, BigDecimal> loadDebtBalances(List<Long> userIds, List<Long> projectIds) {
        if (userIds.isEmpty() || projectIds.isEmpty()) return Map.of();
        Map<Long, BigDecimal> result = new HashMap<>();
        for (Object[] row : advanceBalanceRepository.sumRemainingByUserIdsAndProjectIds(userIds, projectIds)) {
            result.put(((Number) row[0]).longValue(), (BigDecimal) row[1]);
        }
        return result;
    }

    private BigDecimal coalesce(BigDecimal value) {
        return value != null ? value : BigDecimal.ZERO;
    }

    private Project getProjectOrThrow(Long projectId) {
        return projectRepository.findById(projectId)
                .orElseThrow(() -> new ResourceNotFoundException("Project", "id", projectId));
    }

    private void assertDateRange(LocalDate startDate, LocalDate endDate) {
        if (startDate != null && endDate != null && endDate.isBefore(startDate)) {
            throw new BadRequestException("Ngày kết thúc giai đoạn (" + endDate + ") không được trước ngày bắt đầu (" + startDate + ")");
        }
    }

    private void assertLeaderOf(Long userId, Long projectId) {
        if (!projectMemberRepository.existsByProject_IdAndUser_IdAndProjectRole(projectId, userId, ProjectRole.LEADER)) {
            throw new ForbiddenException("You are not the Team Leader of this project");
        }
    }

    private ProjectMemberResponse toMemberResponse(ProjectMember pm) {
        User user = pm.getUser();
        UserProfile profile = user != null ? user.getProfile() : null;
        String avatar = (profile != null && profile.getAvatarFile() != null)
                ? profile.getAvatarFile().getUrl() : null;
        String employeeCode = profile != null ? profile.getEmployeeCode() : null;
        return new ProjectMemberResponse(
                user != null ? user.getId() : null,
                user != null ? user.getFullName() : null,
                avatar,
                employeeCode,
                pm.getProjectRole() != null ? pm.getProjectRole().name() : null,
                pm.getPosition(),
                pm.getJoinedAt()
        );
    }

    private ProjectPhaseResponse toPhaseResponse(ProjectPhase phase) {
        return new ProjectPhaseResponse(
                phase.getId(),
                phase.getPhaseCode(),
                phase.getName(),
                phase.getBudgetLimit(),
                phase.getCurrentSpent(),
                phase.getStatus().name(),
                phase.getStartDate(),
                phase.getEndDate()
        );
    }
}
