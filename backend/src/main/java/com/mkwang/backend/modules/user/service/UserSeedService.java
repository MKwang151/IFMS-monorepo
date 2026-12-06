package com.mkwang.backend.modules.user.service;

import com.mkwang.backend.modules.user.entity.*;
import com.mkwang.backend.modules.user.entity.Role;
import com.mkwang.backend.modules.user.entity.User;
import com.mkwang.backend.modules.user.entity.UserStatus;
import com.mkwang.backend.modules.user.repository.RoleRepository;
import com.mkwang.backend.modules.user.repository.UserRepository;
import java.util.*;
import java.util.List;
import java.util.Optional;
import org.springframework.data.domain.*;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;

/**
 * Ghi/đọc dữ liệu domain user cho bộ seed khởi tạo (config/DataInitializer, DataSeeder) —
 * seed gọi qua service của từng domain thay vì inject repository chéo domain. Không dùng cho nghiệp vụ.
 */
public interface UserSeedService {

    User save(User entity);

    Optional<User> findByEmail(String email);

    long count();

    Optional<Role> findByName(String name);

    Role save(Role entity);
}
