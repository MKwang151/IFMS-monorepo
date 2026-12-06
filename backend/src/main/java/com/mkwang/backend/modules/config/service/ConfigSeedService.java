package com.mkwang.backend.modules.config.service;

import com.mkwang.backend.modules.config.entity.*;
import com.mkwang.backend.modules.config.entity.SystemConfig;
import com.mkwang.backend.modules.config.repository.SystemConfigRepository;
import java.util.*;
import org.springframework.data.domain.*;

/**
 * Ghi/đọc dữ liệu domain config cho bộ seed khởi tạo (config/DataInitializer, DataSeeder) —
 * seed gọi qua service của từng domain thay vì inject repository chéo domain. Không dùng cho nghiệp vụ.
 */
public interface ConfigSeedService {

    SystemConfig save(SystemConfig entity);

    boolean existsById(String id);
}
