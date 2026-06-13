package com.mkwang.mockbank.repository;

import com.mkwang.mockbank.entity.BankTransaction;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Optional;

@Repository
public interface BankTransactionRepository extends JpaRepository<BankTransaction, String> {

    Optional<BankTransaction> findByReferenceNumber(String referenceNumber);
}
