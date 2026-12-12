package com.mkwang.backend.modules.request.repository;

import com.mkwang.backend.modules.request.dto.response.CfoPendingDepartmentResponse;
import com.mkwang.backend.modules.request.entity.Request;
import com.mkwang.backend.modules.request.entity.RequestStatus;
import jakarta.persistence.EntityManager;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Repository;

import java.math.BigDecimal;
import java.util.List;

@Repository
@RequiredArgsConstructor
public class CfoApprovalGroupingRepository {

    private final EntityManager entityManager;

    public List<CfoPendingDepartmentResponse> groupPendingByDepartment(String search) {
        var cb = entityManager.getCriteriaBuilder();
        var query = cb.createQuery(CfoPendingDepartmentResponse.class);
        var request = query.from(Request.class);
        var department = RequestSpecification.cfoDepartment(request);
        var id = department.<Long>get("id");
        var name = department.<String>get("name");
        var code = department.<String>get("code");
        var amount = cb.sum(request.<BigDecimal>get("amount"));
        var pendingScope = RequestSpecification.filterForCfoApprovals(RequestStatus.PENDING, search, null, false);

        query.select(cb.construct(CfoPendingDepartmentResponse.class, id, name, code, cb.count(request), amount))
                .where(pendingScope.toPredicate(request, query, cb))
                .groupBy(id, name, code)
                .orderBy(cb.desc(amount), cb.asc(id));
        return entityManager.createQuery(query).getResultList();
    }
}
