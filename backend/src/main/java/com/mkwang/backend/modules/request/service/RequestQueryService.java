package com.mkwang.backend.modules.request.service;

import com.mkwang.backend.modules.request.entity.*;
import com.mkwang.backend.modules.request.entity.AdvanceBalance;
import com.mkwang.backend.modules.request.entity.AdvanceBalanceStatus;
import com.mkwang.backend.modules.request.entity.Request;
import com.mkwang.backend.modules.request.entity.RequestHistory;
import com.mkwang.backend.modules.request.entity.RequestStatus;
import com.mkwang.backend.modules.request.entity.RequestType;
import com.mkwang.backend.modules.request.repository.AdvanceBalanceRepository;
import com.mkwang.backend.modules.request.repository.RequestRepository;
import jakarta.persistence.LockModeType;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.*;
import java.util.List;
import java.util.Optional;
import org.springframework.data.domain.*;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Repository;

/**
 * Truy vấn chỉ đọc của domain request (yêu cầu, số dư tạm ứng) cho domain khác dùng, thay vì inject repository chéo domain.
 */
public interface RequestQueryService {

    List<Object[]> sumRemainingByUserIdsAndProjectIds(List<Long> userIds, List<Long> projectIds);

    BigDecimal sumRemainingByUserId(Long userId);

    List<Object[]> sumRemainingByUserIds(List<Long> userIds);

    List<Object[]> findTopDebtorsSystemWide(org.springframework.data.domain.Pageable pageable);

    List<AdvanceBalance> findByStatusNotOrderByCreatedAtAscIdAsc(AdvanceBalanceStatus status);

    org.springframework.data.domain.Page<Long> findOutstandingEmployeeIds(String search, org.springframework.data.domain.Pageable page);

    List<AdvanceBalance> findByUser_IdInAndRemainingAmountGreaterThanAndStatusNotOrderByCreatedAtAscIdAsc(List<Long> ids,BigDecimal amount,AdvanceBalanceStatus status);

    List<Object[]> sumOutstandingByProjectPhaseCategoryForProjects(List<Long> projectIds);

    int countPendingForMemberInProjects(Long userId, List<Long> projectIds);

    List<Object[]> countPendingByRequesterIds(List<Long> userIds);

    int countPendingForRequester(Long userId);

    List<Request> findTop10RecentByRequesterInProjects(Long userId, List<Long> projectIds, org.springframework.data.domain.Pageable pageable);

    List<Object[]> sumActiveReservationsForLedgerProjects(List<Long> projectIds);

    List<Object[]> sumPaidByMonthAndType(Long userId, RequestStatus status, List<RequestType> types, LocalDateTime from, LocalDateTime to);

    Page<AdvanceBalance> findAdvanceBalances(Specification<AdvanceBalance> spec, Pageable pageable);
}
