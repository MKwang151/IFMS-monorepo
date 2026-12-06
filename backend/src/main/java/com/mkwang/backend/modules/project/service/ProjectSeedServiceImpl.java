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
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class ProjectSeedServiceImpl implements ProjectSeedService {

    private final ProjectRepository projectRepository;
    private final ProjectPhaseRepository projectPhaseRepository;
    private final PhaseCategoryBudgetRepository phaseCategoryBudgetRepository;
    private final ProjectMemberRepository projectMemberRepository;
    private final ExpenseCategoryRepository expenseCategoryRepository;

    @Override
    public Project save(Project entity) {
        return projectRepository.save(entity);
    }

    @Override
    public List<Project> findAll() {
        return projectRepository.findAll();
    }

    @Override
    public ProjectPhase save(ProjectPhase entity) {
        return projectPhaseRepository.save(entity);
    }

    @Override
    public List<ProjectPhase> saveAll(Iterable<ProjectPhase> entities) {
        return projectPhaseRepository.saveAll(entities);
    }

    @Override
    public List<ProjectPhase> findByProject_IdOrderByCreatedAtAsc(Long projectId) {
        return projectPhaseRepository.findByProject_IdOrderByCreatedAtAsc(projectId);
    }

    @Override
    public PhaseCategoryBudget save(PhaseCategoryBudget entity) {
        return phaseCategoryBudgetRepository.save(entity);
    }

    @Override
    public Optional<PhaseCategoryBudget> findById(PhaseCategoryBudgetId id) {
        return phaseCategoryBudgetRepository.findById(id);
    }

    @Override
    public boolean existsById(PhaseCategoryBudgetId id) {
        return phaseCategoryBudgetRepository.existsById(id);
    }

    @Override
    public ProjectMember save(ProjectMember entity) {
        return projectMemberRepository.save(entity);
    }

    @Override
    public boolean existsByProject_IdAndUser_Id(Long projectId, Long userId) {
        return projectMemberRepository.existsByProject_IdAndUser_Id(projectId, userId);
    }

    @Override
    public Optional<ExpenseCategory> findByName(String name) {
        return expenseCategoryRepository.findByName(name);
    }

    @Override
    public ExpenseCategory save(ExpenseCategory entity) {
        return expenseCategoryRepository.save(entity);
    }
}
