package com.mkwang.backend.modules.accounting.repository;

import com.mkwang.backend.modules.accounting.entity.AccountingJournalLine;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;

public interface AccountingJournalLineRepository extends JpaRepository<AccountingJournalLine, Long>,
        JpaSpecificationExecutor<AccountingJournalLine> {
    @org.springframework.data.jpa.repository.Query(value = """
            SELECT l.department_id, SUM(l.debit_amount - l.credit_amount)
            FROM accounting_journal_lines l JOIN accounting_journals j ON j.id=l.journal_id
            WHERE l.account_code='PROJECT_EXPENSE' AND l.department_id IS NOT NULL
              AND j.posting_date BETWEEN :from AND :to
            GROUP BY l.department_id
            HAVING SUM(l.debit_amount - l.credit_amount) <> 0
            """, nativeQuery = true)
    java.util.List<Object[]> departmentExpenses(java.time.LocalDate from, java.time.LocalDate to);
}
