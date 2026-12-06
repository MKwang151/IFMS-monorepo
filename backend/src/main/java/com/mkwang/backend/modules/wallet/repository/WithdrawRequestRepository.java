package com.mkwang.backend.modules.wallet.repository;

import com.mkwang.backend.modules.wallet.entity.WithdrawRequest;
import com.mkwang.backend.modules.wallet.entity.WithdrawStatus;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Optional;

@Repository
public interface WithdrawRequestRepository extends JpaRepository<WithdrawRequest, Long> {

    /** Row lock (SELECT ... FOR UPDATE) — serializes execute / cancel / reject on the same request. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT w FROM WithdrawRequest w WHERE w.id = :id")
    Optional<WithdrawRequest> findByIdForUpdate(@Param("id") Long id);

    /** All requests by a specific user, ordered newest first. */
    Page<WithdrawRequest> findByUserIdOrderByCreatedAtDesc(Long userId, Pageable pageable);

    /** All requests filtered by status — for Accountant list view. */
    Page<WithdrawRequest> findByStatusOrderByCreatedAtAsc(WithdrawStatus status, Pageable pageable);

    /** All requests across all users — for Accountant management. */
    Page<WithdrawRequest> findAllByOrderByCreatedAtDesc(Pageable pageable);
}
