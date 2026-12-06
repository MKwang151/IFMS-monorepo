package com.mkwang.backend.modules.profile.service;

import com.mkwang.backend.modules.profile.entity.*;
import com.mkwang.backend.modules.profile.entity.UserSecuritySettings;
import com.mkwang.backend.modules.profile.repository.UserSecuritySettingsRepository;
import java.util.*;
import org.springframework.data.domain.*;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class ProfileSeedServiceImpl implements ProfileSeedService {

    private final UserSecuritySettingsRepository userSecuritySettingsRepository;

    @Override
    public UserSecuritySettings save(UserSecuritySettings entity) {
        return userSecuritySettingsRepository.save(entity);
    }

    @Override
    public boolean existsById(Long id) {
        return userSecuritySettingsRepository.existsById(id);
    }

    @Override
    public Optional<UserSecuritySettings> findById(Long id) {
        return userSecuritySettingsRepository.findById(id);
    }
}
