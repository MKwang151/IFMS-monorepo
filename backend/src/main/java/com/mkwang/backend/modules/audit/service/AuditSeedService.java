package com.mkwang.backend.modules.audit.service;

import com.mkwang.backend.modules.audit.entity.*;
import com.mkwang.backend.modules.audit.entity.AuditLog;
import com.mkwang.backend.modules.audit.repository.AuditLogRepository;
import java.util.*;
import org.springframework.data.domain.*;

/**
 * Ghi/đọc dữ liệu domain audit cho bộ seed khởi tạo (config/DataInitializer, DataSeeder) —
 * seed gọi qua service của từng domain thay vì inject repository chéo domain. Không dùng cho nghiệp vụ.
 */
public interface AuditSeedService {

    AuditLog save(AuditLog entity);
}
