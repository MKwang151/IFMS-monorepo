package com.mkwang.backend.modules.chatbot.service.tool;

import com.mkwang.backend.modules.chatbot.dto.response.ChatActionResponse;
import org.springframework.stereotype.Component;

import java.util.*;

/** Navigation button to the right page for the user's role. */
@Component
public class NavigateTool implements ChatTool {

    @Override public String name() { return "navigate"; }
    @Override public String description() { return "Tạo nút điều hướng tới đúng trang trong hệ thống theo vai trò người dùng."; }
    @Override public Map<String, Object> parameters() {
        return Map.of("type", "OBJECT", "properties", Map.of("page", Map.of("type", "STRING", "enum", List.of(
                        "DASHBOARD", "WALLET", "DEPOSIT", "WITHDRAW", "MY_REQUESTS", "NEW_REQUEST", "ADVANCES", "PAYSLIPS",
                        "NOTIFICATIONS", "APPROVALS", "DISBURSEMENTS", "PROJECTS", "COMPANY_FUND", "PAYROLL_MANAGE",
                        "USERS", "DEPARTMENTS", "SETTINGS", "AUDIT_LOGS", "PROFILE"))),
                "required", List.of("page"));
    }
    @Override public Set<String> requiredAnyAuthority() { return Set.of("CHATBOT_USE"); }
    @Override public String dataLabel() { return "trang"; }

    @Override
    public ToolResult execute(Map<String, Object> args, ToolContext ctx) {
        String page = String.valueOf(args.getOrDefault("page", "DASHBOARD")).toUpperCase(Locale.ROOT);
        String[] target = resolve(page, ctx);
        if (target == null) {
            return ToolResult.of(Map.of("page", page, "allowed", false),
                    "Trang này không thuộc quyền truy cập của tài khoản bạn nên mình không thể mở giúp.");
        }
        ChatActionResponse card = ChatActionResponse.builder().type(ChatActionResponse.Type.NAVIGATE)
                .label("Mở " + target[1]).route(target[0]).build();
        return new ToolResult(Map.of("page", page, "route", target[0]), "Bấm nút bên dưới để mở " + target[1] + ".", List.of(card));
    }

    /** [route, label] or null when the page is not for this role. */
    private static String[] resolve(String page, ToolContext c) {
        return switch (page) {
            case "DASHBOARD" -> new String[]{"/dashboard", "trang tổng quan"};
            case "WALLET" -> new String[]{"/wallet", "ví của bạn"};
            case "DEPOSIT" -> c.has("WALLET_DEPOSIT") ? new String[]{"/wallet/deposit", "trang nạp tiền"} : null;
            case "WITHDRAW" -> c.has("WALLET_WITHDRAW") ? new String[]{"/wallet/withdraw", "trang rút tiền"} : null;
            case "MY_REQUESTS" -> new String[]{"/requests", "danh sách yêu cầu của bạn"};
            case "NEW_REQUEST" -> c.has("REQUEST_CREATE") ? new String[]{"/requests/new", "form tạo yêu cầu"} : null;
            case "ADVANCES" -> new String[]{"/advances", "trang tạm ứng"};
            case "PAYSLIPS" -> c.has("PAYROLL_VIEW_SELF") ? new String[]{"/payroll", "phiếu lương"} : null;
            case "NOTIFICATIONS" -> new String[]{"/notifications", "thông báo"};
            case "APPROVALS" -> c.has("REQUEST_APPROVE_TEAM_LEADER") ? new String[]{"/team-leader/approvals", "trang duyệt yêu cầu"}
                    : c.has("REQUEST_APPROVE_PROJECT_TOPUP") ? new String[]{"/manager/approvals", "trang duyệt cấp vốn dự án"}
                    : c.has("REQUEST_APPROVE_DEPT_TOPUP") ? new String[]{"/cfo/approvals", "trang duyệt cấp quota"}
                    : c.has("REQUEST_PAYOUT") ? new String[]{"/accountant/disbursements", "trang giải ngân"} : null;
            case "DISBURSEMENTS" -> c.has("REQUEST_PAYOUT") ? new String[]{"/accountant/disbursements", "trang giải ngân"} : null;
            case "PROJECTS" -> c.has("REQUEST_APPROVE_TEAM_LEADER") ? new String[]{"/team-leader/projects", "dự án bạn quản lý"}
                    : c.has("PROJECT_CREATE") ? new String[]{"/manager/projects", "dự án của phòng"}
                    : new String[]{"/projects", "danh sách dự án"};
            case "COMPANY_FUND" -> c.has("REQUEST_PAYOUT") ? new String[]{"/accountant/system-fund", "quỹ công ty"}
                    : c.has("COMPANY_FUND_VIEW") ? new String[]{"/cfo/system-fund", "quỹ công ty"} : null;
            case "PAYROLL_MANAGE" -> c.has("PAYROLL_MANAGE") ? new String[]{"/accountant/payroll", "quản lý bảng lương"} : null;
            case "USERS" -> c.has("USER_VIEW_LIST") ? new String[]{"/admin/users", "quản lý người dùng"} : null;
            case "DEPARTMENTS" -> c.has("DEPT_MANAGE") ? new String[]{"/admin/departments", "quản lý phòng ban"} : null;
            case "SETTINGS" -> c.has("SYSTEM_CONFIG_MANAGE") ? new String[]{"/admin/settings", "cấu hình hệ thống"} : null;
            case "AUDIT_LOGS" -> c.has("AUDIT_LOG_VIEW") ? new String[]{"/admin/audit-logs", "nhật ký hệ thống"} : null;
            case "PROFILE" -> new String[]{"/profile", "hồ sơ cá nhân"};
            default -> null;
        };
    }
}
