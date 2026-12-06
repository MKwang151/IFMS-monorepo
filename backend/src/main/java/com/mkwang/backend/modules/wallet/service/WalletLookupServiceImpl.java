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
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class WalletLookupServiceImpl implements WalletLookupService {

    private final WalletRepository walletRepository;
    private final LedgerEntryRepository ledgerEntryRepository;

    @Override
    public java.util.List<Object[]> findBalancesByOwnerTypeAndOwnerIds(WalletOwnerType ownerType, java.util.List<Long> ownerIds) {
        return walletRepository.findBalancesByOwnerTypeAndOwnerIds(ownerType, ownerIds);
    }

    @Override
    public List<Object[]> sumDebitGroupedByOwnerAndRange(com.mkwang.backend.modules.wallet.entity.WalletOwnerType ownerType, java.time.LocalDateTime from, java.time.LocalDateTime to) {
        return ledgerEntryRepository.sumDebitGroupedByOwnerAndRange(ownerType, from, to);
    }
}
