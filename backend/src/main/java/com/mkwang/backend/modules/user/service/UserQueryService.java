package com.mkwang.backend.modules.user.service;

import com.mkwang.backend.modules.user.entity.*;
import com.mkwang.backend.modules.user.entity.User;
import com.mkwang.backend.modules.user.entity.UserStatus;
import com.mkwang.backend.modules.user.repository.UserRepository;
import java.util.*;
import java.util.List;
import java.util.Optional;
import org.springframework.data.domain.*;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Repository;

/**
 * Truy cập User tối giản (không phụ thuộc service khác) cho auth/audit/project/organization — tránh vòng phụ thuộc với UserService.
 */
public interface UserQueryService {

    Optional<User> findByEmail(String email);

    boolean existsByEmail(String email);

    List<User> findAvailableDepartmentManagers();

    Optional<User> findById(Long userId);

    User getReferenceById(Long userId);

    User save(User user);
}
