package com.mkwang.backend.modules.accounting.service;

import com.mkwang.backend.modules.accounting.entity.*;
import com.mkwang.backend.modules.accounting.entity.AccountingJournal;
import com.mkwang.backend.modules.accounting.entity.AccountingJournalEvent;
import com.mkwang.backend.modules.accounting.repository.AccountingJournalRepository;
import jakarta.persistence.LockModeType;
import java.util.*;
import java.util.List;
import java.util.Optional;
import org.springframework.data.domain.*;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class AccountingJournalQueryServiceImpl implements AccountingJournalQueryService {

    private final AccountingJournalRepository accountingJournalRepository;

    @Override
    public List<AccountingJournal> findActivitiesForAdvance(Long advanceBalanceId) {
        return accountingJournalRepository.findActivitiesForAdvance(advanceBalanceId);
    }

    @Override
    public List<AccountingJournal> findByRequestIdOrderByIdAsc(Long requestId) {
        return accountingJournalRepository.findByRequestIdOrderByIdAsc(requestId);
    }

    @Override
    public List<AccountingJournal> findByWalletTransactionIdOrderByIdAsc(Long walletTransactionId) {
        return accountingJournalRepository.findByWalletTransactionIdOrderByIdAsc(walletTransactionId);
    }
}
