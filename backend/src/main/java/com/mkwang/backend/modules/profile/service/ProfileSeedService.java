package com.mkwang.backend.modules.profile.service;

import com.mkwang.backend.modules.profile.entity.*;
import com.mkwang.backend.modules.profile.entity.UserSecuritySettings;
import com.mkwang.backend.modules.profile.repository.UserSecuritySettingsRepository;
import java.util.*;
import org.springframework.data.domain.*;

/**
 * Ghi/đọc dữ liệu domain profile cho bộ seed khởi tạo (config/DataInitializer, DataSeeder) —
 * seed gọi qua service của từng domain thay vì inject repository chéo domain. Không dùng cho nghiệp vụ.
 */
public interface ProfileSeedService {

    UserSecuritySettings save(UserSecuritySettings entity);

    boolean existsById(Long id);

    Optional<UserSecuritySettings> findById(Long id);
}
