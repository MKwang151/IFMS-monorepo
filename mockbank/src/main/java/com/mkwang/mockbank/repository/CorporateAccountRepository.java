package com.mkwang.mockbank.repository;

import com.mkwang.mockbank.entity.CorporateAccount;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

@Repository
public interface CorporateAccountRepository extends JpaRepository<CorporateAccount, String> {
}
