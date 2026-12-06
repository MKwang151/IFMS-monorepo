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

/**
 * Truy vấn chỉ đọc bút toán kế toán cho domain wallet.
 */
public interface AccountingJournalQueryService {

    List<AccountingJournal> findActivitiesForAdvance(Long advanceBalanceId);

    List<AccountingJournal> findByRequestIdOrderByIdAsc(Long requestId);

    List<AccountingJournal> findByWalletTransactionIdOrderByIdAsc(Long walletTransactionId);
}
