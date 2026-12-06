package com.mkwang.backend.modules.config.service;

import com.mkwang.backend.modules.config.entity.*;
import com.mkwang.backend.modules.config.entity.SystemConfig;
import com.mkwang.backend.modules.config.repository.SystemConfigRepository;
import java.util.*;
import org.springframework.data.domain.*;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class ConfigSeedServiceImpl implements ConfigSeedService {

    private final SystemConfigRepository systemConfigRepository;

    @Override
    public SystemConfig save(SystemConfig entity) {
        return systemConfigRepository.save(entity);
    }

    @Override
    public boolean existsById(String id) {
        return systemConfigRepository.existsById(id);
    }
}
