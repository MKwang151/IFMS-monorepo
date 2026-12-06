package com.mkwang.backend.modules.audit.service;

import com.mkwang.backend.modules.audit.entity.*;
import com.mkwang.backend.modules.audit.entity.AuditLog;
import com.mkwang.backend.modules.audit.repository.AuditLogRepository;
import java.util.*;
import org.springframework.data.domain.*;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class AuditSeedServiceImpl implements AuditSeedService {

    private final AuditLogRepository auditLogRepository;

    @Override
    public AuditLog save(AuditLog entity) {
        return auditLogRepository.save(entity);
    }
}
