package com.mkwang.backend.modules.organization.service;

import com.mkwang.backend.modules.organization.entity.*;
import com.mkwang.backend.modules.organization.entity.Department;
import com.mkwang.backend.modules.organization.repository.DepartmentRepository;
import java.util.*;
import java.util.Optional;
import org.springframework.data.domain.*;

/**
 * Ghi/đọc dữ liệu domain organization cho bộ seed khởi tạo (config/DataInitializer, DataSeeder) —
 * seed gọi qua service của từng domain thay vì inject repository chéo domain. Không dùng cho nghiệp vụ.
 */
public interface OrganizationSeedService {

    Optional<Department> findByCode(String code);

    Department save(Department entity);
}
