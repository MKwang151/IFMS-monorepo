package com.mkwang.backend.modules.organization.service;

import com.mkwang.backend.modules.organization.entity.*;
import com.mkwang.backend.modules.organization.entity.Department;
import com.mkwang.backend.modules.organization.repository.DepartmentRepository;
import java.util.*;
import java.util.Optional;
import org.springframework.data.domain.*;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class OrganizationSeedServiceImpl implements OrganizationSeedService {

    private final DepartmentRepository departmentRepository;

    @Override
    public Optional<Department> findByCode(String code) {
        return departmentRepository.findByCode(code);
    }

    @Override
    public Department save(Department entity) {
        return departmentRepository.save(entity);
    }
}
