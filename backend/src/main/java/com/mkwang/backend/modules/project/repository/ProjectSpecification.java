package com.mkwang.backend.modules.project.repository;

import com.mkwang.backend.modules.project.entity.PhaseCategoryBudget;
import com.mkwang.backend.modules.project.entity.Project;
import com.mkwang.backend.modules.project.entity.ProjectStatus;
import jakarta.persistence.criteria.Expression;
import jakarta.persistence.criteria.Root;
import jakarta.persistence.criteria.Subquery;
import org.springframework.data.jpa.domain.Specification;

import java.math.BigDecimal;

public class ProjectSpecification {

    private ProjectSpecification() {
    }

    public static Specification<Project> hasDepartmentId(Long departmentId) {
        return (root, query, cb) -> cb.equal(root.get("department").get("id"), departmentId);
    }

    public static Specification<Project> hasStatus(ProjectStatus status) {
        return (root, query, cb) -> cb.equal(root.get("status"), status);
    }

    public static Specification<Project> matchesSearch(String search) {
        return (root, query, cb) -> {
            String pattern = "%" + search.toLowerCase() + "%";
            return cb.or(
                    cb.like(cb.lower(root.get("name")), pattern),
                    cb.like(cb.lower(root.get("projectCode")), pattern)
            );
        };
    }

    public static Specification<Project> fetchCurrentPhase() {
        return (root, query, cb) -> {
            if (query != null && Long.class != query.getResultType()) {
                root.fetch("currentPhase", jakarta.persistence.criteria.JoinType.LEFT);
                query.distinct(true);
            }
            return null;
        };
    }

    public static Specification<Project> hasSpentAtLeastBudgetShare(BigDecimal share) {
        return (root, query, cb) -> {
            Expression<BigDecimal> totalBudget = root.get("totalBudget");
            Expression<BigDecimal> spendingThreshold = cb.prod(totalBudget, share);
            Subquery<BigDecimal> categorySpent = query.subquery(BigDecimal.class);
            Root<PhaseCategoryBudget> categoryBudget = categorySpent.from(PhaseCategoryBudget.class);
            categorySpent.select(cb.sum(categoryBudget.<BigDecimal>get("currentSpent")))
                    .where(cb.equal(categoryBudget.get("phase").get("project"), root));

            // Match the summary's maximum of project and category spend against the same threshold.
            return cb.and(
                    cb.greaterThan(totalBudget, BigDecimal.ZERO),
                    cb.or(
                            cb.greaterThanOrEqualTo(root.<BigDecimal>get("totalSpent"), spendingThreshold),
                            cb.greaterThanOrEqualTo(categorySpent, spendingThreshold)));
        };
    }

    public static Specification<Project> filter(Long departmentId, ProjectStatus status, String search) {
        Specification<Project> specification = Specification.where(fetchCurrentPhase())
                .and(hasDepartmentId(departmentId));

        if (status != null) {
            specification = specification.and(hasStatus(status));
        }
        if (search != null && !search.isBlank()) {
            specification = specification.and(matchesSearch(search.trim()));
        }

        return specification;
    }
}


