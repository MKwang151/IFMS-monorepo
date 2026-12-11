package com.mkwang.backend.modules.ai.repository;

import com.mkwang.backend.modules.ai.entity.DocumentExtraction;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Optional;
import java.util.List;

@Repository
public interface DocumentExtractionRepository extends JpaRepository<DocumentExtraction, Long> {

    Optional<DocumentExtraction> findByIdAndUserId(Long id, Long userId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select e from DocumentExtraction e where e.userId = :user and e.id in :ids order by e.id")
    List<DocumentExtraction> lockScans(@Param("user") Long user, @Param("ids") List<Long> ids);

    List<DocumentExtraction> findByUserIdAndRequestIdOrderByIdAsc(Long userId, Long requestId);

    boolean existsByUserIdAndFileHashAndRequestIdNot(Long userId, String fileHash, Long requestId);

    /** Same invoice (seller tax code + invoice number) already attached to a different request. */
    @Query("""
            SELECT COUNT(e) > 0 FROM DocumentExtraction e
            WHERE e.vendorTaxCode = :taxCode
              AND e.invoiceNumber = :invoiceNumber
              AND e.requestId IS NOT NULL
              AND e.requestId <> :requestId
            """)
    boolean existsInvoiceOnOtherRequest(@Param("taxCode") String taxCode,
                                        @Param("invoiceNumber") String invoiceNumber,
                                        @Param("requestId") Long requestId);
}
