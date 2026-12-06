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
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class RequestQueryServiceImpl implements RequestQueryService {

    private final RequestRepository requestRepository;
    private final AdvanceBalanceRepository advanceBalanceRepository;

    @Override
    public List<Object[]> sumRemainingByUserIdsAndProjectIds(List<Long> userIds, List<Long> projectIds) {
        return advanceBalanceRepository.sumRemainingByUserIdsAndProjectIds(userIds, projectIds);
    }

    @Override
    public BigDecimal sumRemainingByUserId(Long userId) {
        return advanceBalanceRepository.sumRemainingByUserId(userId);
    }

    @Override
    public List<Object[]> sumRemainingByUserIds(List<Long> userIds) {
        return advanceBalanceRepository.sumRemainingByUserIds(userIds);
    }

    @Override
    public List<Object[]> findTopDebtorsSystemWide(org.springframework.data.domain.Pageable pageable) {
        return advanceBalanceRepository.findTopDebtorsSystemWide(pageable);
    }

    @Override
    public List<AdvanceBalance> findByStatusNotOrderByCreatedAtAscIdAsc(AdvanceBalanceStatus status) {
        return advanceBalanceRepository.findByStatusNotOrderByCreatedAtAscIdAsc(status);
    }

    @Override
    public org.springframework.data.domain.Page<Long> findOutstandingEmployeeIds(String search, org.springframework.data.domain.Pageable page) {
        return advanceBalanceRepository.findOutstandingEmployeeIds(search, page);
    }

    @Override
    public List<AdvanceBalance> findByUser_IdInAndRemainingAmountGreaterThanAndStatusNotOrderByCreatedAtAscIdAsc(List<Long> ids,BigDecimal amount,AdvanceBalanceStatus status) {
        return advanceBalanceRepository.findByUser_IdInAndRemainingAmountGreaterThanAndStatusNotOrderByCreatedAtAscIdAsc(ids, amount, status);
    }

    @Override
    public List<Object[]> sumOutstandingByProjectPhaseCategoryForProjects(List<Long> projectIds) {
        return advanceBalanceRepository.sumOutstandingByProjectPhaseCategoryForProjects(projectIds);
    }

    @Override
    public int countPendingForMemberInProjects(Long userId, List<Long> projectIds) {
        return requestRepository.countPendingForMemberInProjects(userId, projectIds);
    }

    @Override
    public List<Object[]> countPendingByRequesterIds(List<Long> userIds) {
        return requestRepository.countPendingByRequesterIds(userIds);
    }

    @Override
    public int countPendingForRequester(Long userId) {
        return requestRepository.countPendingForRequester(userId);
    }

    @Override
    public List<Request> findTop10RecentByRequesterInProjects(Long userId, List<Long> projectIds, org.springframework.data.domain.Pageable pageable) {
        return requestRepository.findTop10RecentByRequesterInProjects(userId, projectIds, pageable);
    }

    @Override
    public List<Object[]> sumActiveReservationsForLedgerProjects(List<Long> projectIds) {
        return requestRepository.sumActiveReservationsForLedgerProjects(projectIds);
    }

    @Override
    public List<Object[]> sumPaidByMonthAndType(Long userId, RequestStatus status, List<RequestType> types, LocalDateTime from, LocalDateTime to) {
        return requestRepository.sumPaidByMonthAndType(userId, status, types, from, to);
    }

    @Override
    public Page<AdvanceBalance> findAdvanceBalances(Specification<AdvanceBalance> spec, Pageable pageable) {
        return advanceBalanceRepository.findAll(spec, pageable);
    }
}
