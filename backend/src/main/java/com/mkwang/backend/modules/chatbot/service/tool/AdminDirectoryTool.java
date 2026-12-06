package com.mkwang.backend.modules.chatbot.service.tool;

import com.mkwang.backend.modules.organization.dto.response.DepartmentBudgetResponse;
import com.mkwang.backend.modules.organization.service.DepartmentService;
import com.mkwang.backend.modules.user.dto.response.AdminUserSummaryResponse;
import com.mkwang.backend.modules.user.service.UserService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.*;

/** Admin only: look up user accounts and departments (no financial data). */
@Component
@RequiredArgsConstructor
public class AdminDirectoryTool implements ChatTool {

    private final UserService userService;
    private final DepartmentService departmentService;

    @Override public String name() { return "admin_directory"; }
    @Override public String description() {
        return "Quản trị viên: tra cứu tài khoản người dùng (tên, email, vai trò, phòng ban, trạng thái) và danh sách phòng ban.";
    }
    @Override public Map<String, Object> parameters() {
        return Map.of("type", "OBJECT", "properties", Map.of(
                "search", Map.of("type", "STRING", "description", "Tên/email/mã nhân viên cần tìm (tùy chọn)"),
                "status", Map.of("type", "STRING", "enum", List.of("ACTIVE", "LOCKED", "PENDING")),
                "what", Map.of("type", "STRING", "enum", List.of("USERS", "DEPARTMENTS"))));
    }
    @Override public Set<String> requiredAnyAuthority() { return Set.of("USER_VIEW_LIST"); }
    @Override public String dataLabel() { return "danh sách người dùng"; }

    @Override
    public ToolResult execute(Map<String, Object> args, ToolContext ctx) {
        if ("DEPARTMENTS".equalsIgnoreCase(String.valueOf(args.get("what"))) && ctx.has("DEPT_MANAGE")) {
            List<DepartmentBudgetResponse> depts = departmentService.getDepartmentBudgetOverview();
            StringBuilder text = new StringBuilder("Hệ thống có **").append(depts.size()).append("** phòng ban:");
            depts.forEach(d -> text.append("\n- ").append(d.name()).append(" (").append(d.code()).append(")"));
            return ToolResult.of(Map.of("departments", depts), text.toString());
        }
        String search = args.get("search") == null ? null : String.valueOf(args.get("search"));
        String status = args.get("status") == null ? null : String.valueOf(args.get("status")).toUpperCase(Locale.ROOT);
        var page = userService.getAdminUsers(null, null, status, search, 1, 20);
        List<Map<String, Object>> items = new ArrayList<>();
        StringBuilder text = new StringBuilder("Tìm thấy **").append(page.getTotal()).append("** tài khoản")
                .append(status == null ? "" : " trạng thái " + status).append(search == null ? "" : " khớp \"" + search + "\"").append(":");
        for (AdminUserSummaryResponse u : page.getItems()) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("fullName", u.getFullName());
            m.put("email", u.getEmail());
            m.put("employeeCode", u.getEmployeeCode());
            m.put("role", u.getRole());
            m.put("departmentName", u.getDepartmentName());
            m.put("status", u.getStatus());
            items.add(m);
            text.append("\n- ").append(u.getFullName()).append(" · ").append(u.getEmail()).append(" · ").append(u.getRole())
                    .append(u.getDepartmentName() == null ? "" : " · " + u.getDepartmentName()).append(" · ").append(u.getStatus());
        }
        return ToolResult.of(Map.of("total", page.getTotal(), "items", items), text.toString());
    }
}
