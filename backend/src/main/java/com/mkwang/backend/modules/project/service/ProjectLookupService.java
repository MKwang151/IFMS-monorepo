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

/**
 * Truy vấn chỉ đọc của domain project (thành viên, giai đoạn, ngân sách danh mục, dự án) cho domain khác dùng.
 */
public interface ProjectLookupService {

    List<ProjectMember> findByProject_IdAndProjectRole(Long projectId, ProjectRole projectRole);

    List<Long> findProjectIdsByLeader(Long userId);

    List<ProjectPhase> findByProject_IdOrderByCreatedAtAsc(Long projectId);

    List<ProjectPhase> findByProject_IdInOrderByProject_IdAscCreatedAtAsc(List<Long> projectIds);

    List<PhaseCategoryBudget> findByIdPhaseId(Long phaseId);

    List<PhaseCategoryBudget> findByPhase_Project_IdIn(List<Long> projectIds);

    List<Project> findAllByOrderByCreatedAtDesc();

    Optional<ProjectPhase> findPhaseById(Long phaseId);

    Optional<PhaseCategoryBudget> findCategoryBudgetById(PhaseCategoryBudgetId id);

    Optional<Project> findProjectById(Long projectId);

    Page<Project> findProjects(Specification<Project> spec, Pageable pageable);

    List<ExpenseCategory> findExpenseCategoriesByIds(Iterable<Long> ids);
}
