package com.mkwang.backend.modules.user.controller;

import com.mkwang.backend.common.dto.ApiResponse;
import com.mkwang.backend.modules.user.dto.response.AdminRoleResponse;
import com.mkwang.backend.modules.user.service.UserService;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/admin/roles")
@RequiredArgsConstructor
public class AdminRoleController {
    private final UserService users;

    @GetMapping
    public ApiResponse<List<AdminRoleResponse>> getRoles() {
        return ApiResponse.success(users.getAdminRoles());
    }
}
