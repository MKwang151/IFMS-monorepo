package com.mkwang.backend.modules.wallet.service;

import com.mkwang.backend.modules.wallet.entity.*;
import com.mkwang.backend.modules.wallet.entity.LedgerEntry;
import com.mkwang.backend.modules.wallet.entity.Wallet;
import com.mkwang.backend.modules.wallet.entity.WalletOwnerType;
import com.mkwang.backend.modules.wallet.repository.LedgerEntryRepository;
import com.mkwang.backend.modules.wallet.repository.WalletRepository;
import jakarta.persistence.LockModeType;
import java.time.LocalDateTime;
import java.util.*;
import java.util.List;
import java.util.Optional;
import org.springframework.data.domain.*;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Repository;

/**
 * Truy vấn chỉ đọc số dư ví / sổ cái cho domain accounting và dashboard.
 */
public interface WalletLookupService {

    java.util.List<Object[]> findBalancesByOwnerTypeAndOwnerIds(WalletOwnerType ownerType, java.util.List<Long> ownerIds);

    List<Object[]> sumDebitGroupedByOwnerAndRange(com.mkwang.backend.modules.wallet.entity.WalletOwnerType ownerType, java.time.LocalDateTime from, java.time.LocalDateTime to);
}
