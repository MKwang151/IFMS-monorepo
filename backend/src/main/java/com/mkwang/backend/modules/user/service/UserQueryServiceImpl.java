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
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class UserQueryServiceImpl implements UserQueryService {

    private final UserRepository userRepository;

    @Override
    public Optional<User> findByEmail(String email) {
        return userRepository.findByEmail(email);
    }

    @Override
    public boolean existsByEmail(String email) {
        return userRepository.existsByEmail(email);
    }

    @Override
    public List<User> findAvailableDepartmentManagers() {
        return userRepository.findAvailableDepartmentManagers();
    }

    @Override
    public Optional<User> findById(Long userId) {
        return userRepository.findById(userId);
    }

    @Override
    public User getReferenceById(Long userId) {
        return userRepository.getReferenceById(userId);
    }

    @Override
    public User save(User user) {
        return userRepository.save(user);
    }
}
