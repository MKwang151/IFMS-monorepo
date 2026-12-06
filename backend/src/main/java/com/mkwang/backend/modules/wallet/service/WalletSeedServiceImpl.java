package com.mkwang.backend.modules.wallet.service;

import com.mkwang.backend.modules.wallet.entity.*;
import com.mkwang.backend.modules.wallet.entity.DepositLog;
import com.mkwang.backend.modules.wallet.entity.Wallet;
import com.mkwang.backend.modules.wallet.entity.WalletOwnerType;
import com.mkwang.backend.modules.wallet.entity.WithdrawRequest;
import com.mkwang.backend.modules.wallet.entity.WithdrawStatus;
import com.mkwang.backend.modules.wallet.repository.DepositLogRepository;
import com.mkwang.backend.modules.wallet.repository.WalletRepository;
import com.mkwang.backend.modules.wallet.repository.WithdrawRequestRepository;
import jakarta.persistence.LockModeType;
import java.util.*;
import java.util.Optional;
import org.springframework.data.domain.*;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class WalletSeedServiceImpl implements WalletSeedService {

    private final WalletRepository walletRepository;
    private final DepositLogRepository depositLogRepository;
    private final WithdrawRequestRepository withdrawRequestRepository;

    @Override
    public Wallet save(Wallet entity) {
        return walletRepository.save(entity);
    }

    @Override
    public boolean existsByOwnerTypeAndOwnerId(WalletOwnerType ownerType, Long ownerId) {
        return walletRepository.existsByOwnerTypeAndOwnerId(ownerType, ownerId);
    }

    @Override
    public Optional<Wallet> findByOwnerTypeAndOwnerId(WalletOwnerType ownerType, Long ownerId) {
        return walletRepository.findByOwnerTypeAndOwnerId(ownerType, ownerId);
    }

    @Override
    public java.math.BigDecimal sumAllBalancesExcept(WalletOwnerType excludeType) {
        return walletRepository.sumAllBalancesExcept(excludeType);
    }

    @Override
    public DepositLog save(DepositLog entity) {
        return depositLogRepository.save(entity);
    }

    @Override
    public WithdrawRequest save(WithdrawRequest entity) {
        return withdrawRequestRepository.save(entity);
    }
}
