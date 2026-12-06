package com.mkwang.backend.modules.chatbot.service.tool;

import com.mkwang.backend.modules.config.entity.SystemConfig;
import com.mkwang.backend.modules.config.service.SystemConfigService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.*;

/** Admin only: read the system configuration values. */
@Component
@RequiredArgsConstructor
public class SystemConfigTool implements ChatTool {

    private final SystemConfigService systemConfigService;

    @Override public String name() { return "get_system_configs"; }
    @Override public String description() { return "Quản trị viên: xem các cấu hình hệ thống (khóa, giá trị, mô tả)."; }
    @Override public Map<String, Object> parameters() { return Map.of(); }
    @Override public Set<String> requiredAnyAuthority() { return Set.of("SYSTEM_CONFIG_MANAGE"); }
    @Override public String dataLabel() { return "cấu hình hệ thống"; }

    @Override
    public ToolResult execute(Map<String, Object> args, ToolContext ctx) {
        List<Map<String, Object>> items = new ArrayList<>();
        StringBuilder text = new StringBuilder("Cấu hình hệ thống hiện tại:");
        for (SystemConfig c : systemConfigService.getAllForAdmin()) {
            items.add(Map.of("key", c.getKey(), "value", String.valueOf(c.getValue()),
                    "description", String.valueOf(c.getDescription())));
            text.append("\n- ").append(c.getKey()).append(" = **").append(c.getValue()).append("**")
                    .append(c.getDescription() == null ? "" : " (" + c.getDescription() + ")");
        }
        return ToolResult.of(Map.of("configs", items), text.toString());
    }
}
