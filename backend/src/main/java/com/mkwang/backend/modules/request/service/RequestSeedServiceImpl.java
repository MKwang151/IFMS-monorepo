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
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class RequestSeedServiceImpl implements RequestSeedService {

    private final RequestRepository requestRepository;
    private final AdvanceBalanceRepository advanceBalanceRepository;

    @Override
    public Request save(Request entity) {
        return requestRepository.save(entity);
    }

    @Override
    public long count() {
        return requestRepository.count();
    }

    @Override
    public AdvanceBalance save(AdvanceBalance entity) {
        return advanceBalanceRepository.save(entity);
    }
}
