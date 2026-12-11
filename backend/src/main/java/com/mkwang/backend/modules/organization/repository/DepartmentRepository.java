package com.mkwang.backend.modules.organization.repository;

import com.mkwang.backend.modules.organization.entity.Department;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Optional;
import java.math.BigDecimal;

@Repository
public interface DepartmentRepository extends JpaRepository<Department, Long>, JpaSpecificationExecutor<Department> {

    Optional<Department> findByCode(String code);

    boolean existsByCode(String code);

    boolean existsByName(String name);

    boolean existsByNameAndIdNot(String name, Long id);

    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @Query("select d from Department d where d.id = :id")
    Optional<Department> findByIdForUpdate(@Param("id") Long id);

    @Modifying
    @Query("""
            update Department d set d.totalProjectQuota = coalesce(d.totalProjectQuota, 0) + :quota,
                d.totalAvailableBalance = coalesce(d.totalAvailableBalance, 0) + :available
            where d.id = :id
            """)
    int adjustFunding(@Param("id") Long id, @Param("quota") BigDecimal quota,
                      @Param("available") BigDecimal available);

    boolean existsByCodeAndIdNot(String code, Long id);
}

