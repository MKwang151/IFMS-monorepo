package com.mkwang.backend.modules.project.service;

import com.mkwang.backend.modules.project.entity.*;
import com.mkwang.backend.modules.project.entity.ExpenseCategory;
import com.mkwang.backend.modules.project.entity.PhaseCategoryBudget;
import com.mkwang.backend.modules.project.entity.PhaseCategoryBudgetId;
import com.mkwang.backend.modules.project.entity.PhaseStatus;
import com.mkwang.backend.modules.project.entity.Project;
import com.mkwang.backend.modules.project.entity.ProjectMember;
import com.mkwang.backend.modules.project.entity.ProjectMemberId;
import com.mkwang.backend.modules.project.entity.ProjectPhase;
import com.mkwang.backend.modules.project.entity.ProjectRole;
import com.mkwang.backend.modules.project.entity.ProjectStatus;
import com.mkwang.backend.modules.project.repository.ExpenseCategoryRepository;
import com.mkwang.backend.modules.project.repository.PhaseCategoryBudgetRepository;
import com.mkwang.backend.modules.project.repository.ProjectMemberRepository;
import com.mkwang.backend.modules.project.repository.ProjectPhaseRepository;
import com.mkwang.backend.modules.project.repository.ProjectRepository;
import com.mkwang.backend.modules.user.entity.User;
import java.math.BigDecimal;
import java.util.*;
import java.util.List;
import java.util.Optional;
import org.springframework.data.domain.*;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Repository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class ProjectLookupServiceImpl implements ProjectLookupService {

    private final ProjectMemberRepository projectMemberRepository;
    private final ProjectPhaseRepository projectPhaseRepository;
    private final PhaseCategoryBudgetRepository phaseCategoryBudgetRepository;
    private final ProjectRepository projectRepository;
    private final ExpenseCategoryRepository expenseCategoryRepository;

    @Override
    public List<ProjectMember> findByProject_IdAndProjectRole(Long projectId, ProjectRole projectRole) {
        return projectMemberRepository.findByProject_IdAndProjectRole(projectId, projectRole);
    }

    @Override
    public List<Long> findProjectIdsByLeader(Long userId) {
        return projectMemberRepository.findProjectIdsByLeader(userId);
    }

    @Override
    public List<ProjectPhase> findByProject_IdOrderByCreatedAtAsc(Long projectId) {
        return projectPhaseRepository.findByProject_IdOrderByCreatedAtAsc(projectId);
    }

    @Override
    public List<ProjectPhase> findByProject_IdInOrderByProject_IdAscCreatedAtAsc(List<Long> projectIds) {
        return projectPhaseRepository.findByProject_IdInOrderByProject_IdAscCreatedAtAsc(projectIds);
    }

    @Override
    public List<PhaseCategoryBudget> findByIdPhaseId(Long phaseId) {
        return phaseCategoryBudgetRepository.findByIdPhaseId(phaseId);
    }

    @Override
    public List<PhaseCategoryBudget> findByPhase_Project_IdIn(List<Long> projectIds) {
        return phaseCategoryBudgetRepository.findByPhase_Project_IdIn(projectIds);
    }

    @Override
    public List<Project> findAllByOrderByCreatedAtDesc() {
        return projectRepository.findAllByOrderByCreatedAtDesc();
    }

    @Override
    public Optional<ProjectPhase> findPhaseById(Long phaseId) {
        return projectPhaseRepository.findById(phaseId);
    }

    @Override
    public Optional<PhaseCategoryBudget> findCategoryBudgetById(PhaseCategoryBudgetId id) {
        return phaseCategoryBudgetRepository.findById(id);
    }

    @Override
    public Optional<Project> findProjectById(Long projectId) {
        return projectRepository.findById(projectId);
    }

    @Override
    public Page<Project> findProjects(Specification<Project> spec, Pageable pageable) {
        return projectRepository.findAll(spec, pageable);
    }

    @Override
    public List<ExpenseCategory> findExpenseCategoriesByIds(Iterable<Long> ids) {
        return expenseCategoryRepository.findAllById(ids);
    }
}
