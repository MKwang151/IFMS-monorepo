package com.mkwang.backend.modules.config.controller;

import com.mkwang.backend.common.dto.ApiResponse;
import com.mkwang.backend.modules.config.service.SystemConfigService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequiredArgsConstructor
public class MaintenanceStatusController {
    private final SystemConfigService settings;

    @GetMapping("/maintenance/status")
    public ResponseEntity<ApiResponse<Boolean>> status() {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(ApiResponse.success(settings.getAsBoolean(SystemConfigService.MAINTENANCE_MODE, false)));
    }
}
