package com.mkwang.backend.modules.request.repository;

import com.mkwang.backend.modules.request.entity.Request;
import com.mkwang.backend.modules.request.entity.RequestStatus;
import com.mkwang.backend.modules.request.entity.RequestType;
import jakarta.persistence.criteria.From;
import jakarta.persistence.criteria.JoinType;
import jakarta.persistence.criteria.Root;
import org.springframework.data.jpa.domain.Specification;

import java.util.List;
import java.util.Locale;

public class RequestSpecification {

    private RequestSpecification() {}

    public static Specification<Request> filterVerifiedCosts(Long projectId) {
        return Specification.where(hasProjectId(projectId))
                .and(hasTypeIn(List.of(RequestType.EXPENSE,RequestType.REIMBURSE)))
                .and(hasStatusIn(List.of(RequestStatus.PAID,RequestStatus.ACCOUNTANT_VERIFIED)));
    }
    public static Specification<Request> filterHistorical(String search) {
        return Specification.where(hasStatusIn(List.of(RequestStatus.PAID,RequestStatus.ACCOUNTANT_VERIFIED)))
                .and((root,query,cb)->cb.like(cb.lower(root.get("requestCode")),"%"+search.toLowerCase(java.util.Locale.ROOT)+"%"));
    }

    public static Specification<Request> hasRequester(Long userId) {
        return (root, query, cb) -> cb.equal(root.get("requester").get("id"), userId);
    }

    public static Specification<Request> hasType(RequestType type) {
        return (root, query, cb) ->
                type == null ? null : cb.equal(root.get("type"), type);
    }

    public static Specification<Request> hasStatus(RequestStatus status) {
        return (root, query, cb) ->
                status == null ? null : cb.equal(root.get("status"), status);
    }

    public static Specification<Request> hasStatusIn(List<RequestStatus> statuses) {
        return (root, query, cb) ->
                (statuses == null || statuses.isEmpty()) ? null : root.get("status").in(statuses);
    }

    public static Specification<Request> matchesSearch(String search) {
        return (root, query, cb) -> {
            if (search == null || search.isBlank()) return null;
            String pattern = "%" + search.toLowerCase() + "%";
            return cb.or(
                    cb.like(cb.lower(root.get("requestCode")), pattern),
                    cb.like(cb.lower(root.get("description")), pattern)
            );
        };
    }

    public static Specification<Request> filter (Long userId, RequestType type, RequestStatus status, String search) {
        return Specification.where(hasRequester(userId))
                .and(hasType(type))
                .and(hasStatus(status))
                .and(matchesSearch(search));
    }

    public static Specification<Request> filterMine(Long userId, RequestType type, RequestStatus status, String search,
            java.time.LocalDate from, java.time.LocalDate to) {
        var spec = filter(userId, type, status, search);
        if (from != null) spec = spec.and(createdAtOrAfter(from.atStartOfDay()));
        if (to != null) spec = spec.and(createdBefore(to.plusDays(1).atStartOfDay()));
        return spec;
    }

    private static Specification<Request> createdAtOrAfter(java.time.LocalDateTime boundary) {
        return (root, query, cb) -> cb.greaterThanOrEqualTo(root.get("createdAt"), boundary);
    }

    private static Specification<Request> createdBefore(java.time.LocalDateTime boundary) {
        return (root, query, cb) -> cb.lessThan(root.get("createdAt"), boundary);
    }

    public static Specification<Request> hasTypeIn(List<RequestType> types) {
        return (root, query, cb) ->
                (types == null || types.isEmpty()) ? null : root.get("type").in(types);
    }

    public static Specification<Request> projectIdIn(List<Long> projectIds) {
        return (root, query, cb) ->
                (projectIds == null || projectIds.isEmpty())
                        ? cb.disjunction()
                        : root.get("project").get("id").in(projectIds);
    }

    public static Specification<Request> requesterIsNot(Long userId) {
        return (root, query, cb) ->
                userId == null ? null : cb.notEqual(root.get("requester").get("id"), userId);
    }

    public static Specification<Request> hasProjectId(Long projectId) {
        return (root, query, cb) ->
                projectId == null ? null : cb.equal(root.get("project").get("id"), projectId);
    }

    public static Specification<Request> hasProjectDepartment(Long departmentId) {
        return (root, query, cb) ->
                departmentId == null
                        ? cb.disjunction()
                        : cb.equal(root.get("project").get("department").get("id"), departmentId);
    }

    public static Specification<Request> filterForTlApprovals(
            Long leaderId,
            List<Long> leaderProjectIds,
            RequestType type,
            RequestStatus status,
            Long projectId,
            String search) {

        List<RequestType> allowedTypes = (type != null)
                ? List.of(type)
                : List.of(RequestType.ADVANCE, RequestType.EXPENSE, RequestType.REIMBURSE);
        // This filter backs the leader's decision history. Later accounting actions
        // keep the original approval, including a subsequent rejection by Accounting.
        Specification<Request> statusFilter = status == RequestStatus.APPROVED_BY_TEAM_LEADER
                ? hasStatusIn(List.of(RequestStatus.APPROVED_BY_TEAM_LEADER, RequestStatus.ACCOUNTANT_VERIFIED,
                        RequestStatus.PAID, RequestStatus.REVERSED))
                    .or((root, query, cb) -> cb.and(cb.equal(root.get("status"), RequestStatus.REJECTED),
                            cb.isNotNull(root.get("approvedAmount"))))
                : hasStatus(status != null ? status : RequestStatus.PENDING);

        return Specification.where(statusFilter)
                .and(hasTypeIn(allowedTypes))
                .and(projectIdIn(leaderProjectIds))
                .and(requesterIsNot(leaderId))
                .and(hasProjectId(projectId))
                .and(matchesSearch(search));
    }

    public static Specification<Request> filterForManagerApprovals(Long departmentId, RequestStatus status, String search) {
        return Specification.where(hasStatus(status))
                .and(hasType(RequestType.PROJECT_TOPUP))
                .and(hasProjectDepartment(departmentId))
                .and(matchesSearch(search));
    }

    public static Specification<Request> filterForAccountantDisbursements(RequestType type, String search) {
        List<RequestType> allowedTypes = (type != null)
                ? List.of(type)
                : List.of(RequestType.ADVANCE, RequestType.EXPENSE, RequestType.REIMBURSE);

        return Specification.where(hasStatusIn(List.of(RequestStatus.APPROVED_BY_TEAM_LEADER, RequestStatus.ACCOUNTANT_VERIFIED)))
                .and(hasTypeIn(allowedTypes))
                .and(matchesSearch(search));
    }

    public static Specification<Request> filterForCfoApprovals(
            RequestStatus status, String search, Long departmentId, boolean unassignedDepartment) {
        return Specification.where(hasStatus(status))
                .and(hasType(RequestType.DEPARTMENT_TOPUP))
                .and((root, query, cb) -> {
                    var scope = cb.conjunction();
                    if (departmentId != null || unassignedDepartment) {
                        var id = cfoDepartment(root).get("id");
                        scope = unassignedDepartment ? cb.isNull(id) : cb.equal(id, departmentId);
                    }
                    if (search == null || search.isBlank()) return scope;

                    String pattern = "%" + search.strip().toLowerCase(Locale.ROOT) + "%";
                    var requester = leftJoin(root, "requester");
                    var department = cfoDepartment(root);
                    return cb.and(scope, cb.or(
                            cb.like(cb.lower(root.get("requestCode")), pattern),
                            cb.like(cb.lower(root.get("description")), pattern),
                            cb.like(cb.lower(requester.get("fullName")), pattern),
                            cb.like(cb.lower(department.get("name")), pattern),
                            cb.like(cb.lower(department.get("code")), pattern)
                    ));
                });
    }

    static From<?, ?> cfoDepartment(Root<Request> root) {
        return leftJoin(leftJoin(root, "requester"), "department");
    }

    private static From<?, ?> leftJoin(From<?, ?> from, String attribute) {
        for (var join : from.getJoins()) {
            if (join.getAttribute().getName().equals(attribute) && join.getJoinType() == JoinType.LEFT) {
                return join;
            }
        }
        return from.join(attribute, JoinType.LEFT);
    }
}
