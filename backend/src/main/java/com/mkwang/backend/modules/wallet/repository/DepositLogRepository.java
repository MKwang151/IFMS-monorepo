package com.mkwang.backend.modules.wallet.repository;

import com.mkwang.backend.modules.wallet.entity.DepositLog;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.stereotype.Repository;

import java.util.Optional;

@Repository
public interface DepositLogRepository extends JpaRepository<DepositLog, Long>,
        JpaSpecificationExecutor<DepositLog> {
    Optional<DepositLog> findByDepositCode(String depositCode);

    /** Row lock — concurrent IPN deliveries for the same order are processed one at a time. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT d FROM DepositLog d WHERE d.depositCode = :code")
    Optional<DepositLog> findByDepositCodeForUpdate(@Param("code") String depositCode);
}
