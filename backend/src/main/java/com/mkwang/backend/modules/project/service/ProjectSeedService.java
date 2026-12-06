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

/**
 * Ghi/đọc dữ liệu domain project cho bộ seed khởi tạo (config/DataInitializer, DataSeeder) —
 * seed gọi qua service của từng domain thay vì inject repository chéo domain. Không dùng cho nghiệp vụ.
 */
public interface ProjectSeedService {

    Project save(Project entity);

    List<Project> findAll();

    ProjectPhase save(ProjectPhase entity);

    List<ProjectPhase> saveAll(Iterable<ProjectPhase> entities);

    List<ProjectPhase> findByProject_IdOrderByCreatedAtAsc(Long projectId);

    PhaseCategoryBudget save(PhaseCategoryBudget entity);

    Optional<PhaseCategoryBudget> findById(PhaseCategoryBudgetId id);

    boolean existsById(PhaseCategoryBudgetId id);

    ProjectMember save(ProjectMember entity);

    boolean existsByProject_IdAndUser_Id(Long projectId, Long userId);

    Optional<ExpenseCategory> findByName(String name);

    ExpenseCategory save(ExpenseCategory entity);
}
