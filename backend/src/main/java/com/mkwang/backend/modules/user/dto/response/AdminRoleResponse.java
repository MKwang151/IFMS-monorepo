package com.mkwang.backend.modules.user.dto.response;

import com.mkwang.backend.modules.user.entity.Permission;
import java.util.Set;

public record AdminRoleResponse(Long id, String name, Set<Permission> permissions) {}
