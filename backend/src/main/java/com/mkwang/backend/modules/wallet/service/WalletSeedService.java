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

/**
 * Ghi/đọc dữ liệu domain wallet cho bộ seed khởi tạo (config/DataInitializer, DataSeeder) —
 * seed gọi qua service của từng domain thay vì inject repository chéo domain. Không dùng cho nghiệp vụ.
 */
public interface WalletSeedService {

    Wallet save(Wallet entity);

    boolean existsByOwnerTypeAndOwnerId(WalletOwnerType ownerType, Long ownerId);

    Optional<Wallet> findByOwnerTypeAndOwnerId(WalletOwnerType ownerType, Long ownerId);

    java.math.BigDecimal sumAllBalancesExcept(WalletOwnerType excludeType);

    DepositLog save(DepositLog entity);

    WithdrawRequest save(WithdrawRequest entity);
}
