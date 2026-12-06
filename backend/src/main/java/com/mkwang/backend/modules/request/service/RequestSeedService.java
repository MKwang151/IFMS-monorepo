package com.mkwang.backend.modules.request.service;

import com.mkwang.backend.modules.request.entity.*;
import com.mkwang.backend.modules.request.entity.AdvanceBalance;
import com.mkwang.backend.modules.request.entity.AdvanceBalanceStatus;
import com.mkwang.backend.modules.request.entity.Request;
import com.mkwang.backend.modules.request.entity.RequestHistory;
import com.mkwang.backend.modules.request.entity.RequestStatus;
import com.mkwang.backend.modules.request.entity.RequestType;
import com.mkwang.backend.modules.request.repository.AdvanceBalanceRepository;
import com.mkwang.backend.modules.request.repository.RequestRepository;
import jakarta.persistence.LockModeType;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.*;
import java.util.List;
import java.util.Optional;
import org.springframework.data.domain.*;

/**
 * Ghi/đọc dữ liệu domain request cho bộ seed khởi tạo (config/DataInitializer, DataSeeder) —
 * seed gọi qua service của từng domain thay vì inject repository chéo domain. Không dùng cho nghiệp vụ.
 */
public interface RequestSeedService {

    Request save(Request entity);

    long count();

    AdvanceBalance save(AdvanceBalance entity);
}
