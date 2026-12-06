package com.mkwang.backend.modules.chatbot.service.tool;

import java.math.BigDecimal;
import java.text.DecimalFormat;
import java.text.DecimalFormatSymbols;
import java.util.Locale;
import java.util.Map;

/** Vietnamese formatting helpers for rule-based answers. */
public final class ToolFormat {

    private ToolFormat() {
    }

    private static final Map<String, String> STATUS = Map.ofEntries(
            Map.entry("PENDING", "chờ duyệt"),
            Map.entry("APPROVED_BY_TEAM_LEADER", "trưởng nhóm đã duyệt, chờ giải ngân"),
            Map.entry("APPROVED_BY_MANAGER", "quản lý đã duyệt"),
            Map.entry("APPROVED_BY_CFO", "CFO đã duyệt"),
            Map.entry("PENDING_ACCOUNTANT_EXECUTION", "chờ kế toán xử lý"),
            Map.entry("PAID", "đã chi trả"),
            Map.entry("REJECTED", "bị từ chối"),
            Map.entry("CANCELLED", "đã hủy"),
            Map.entry("OUTSTANDING", "chưa hoàn"),
            Map.entry("PARTIALLY_SETTLED", "đã hoàn một phần"),
            Map.entry("SETTLED", "đã hoàn xong"));

    private static final Map<String, String> TYPE = Map.of(
            "ADVANCE", "tạm ứng", "EXPENSE", "thanh toán chi phí", "REIMBURSE", "hoàn ứng",
            "PROJECT_TOPUP", "cấp vốn dự án", "DEPARTMENT_TOPUP", "cấp quota phòng ban");

    public static String money(Object value) {
        if (value == null) {
            return "—";
        }
        BigDecimal amount = value instanceof BigDecimal b ? b : new BigDecimal(String.valueOf(value));
        DecimalFormat f = new DecimalFormat("#,##0", DecimalFormatSymbols.getInstance(Locale.ROOT));
        return f.format(amount).replace(',', '.') + " ₫";
    }

    public static String status(Object code) {
        return code == null ? "—" : STATUS.getOrDefault(String.valueOf(code), String.valueOf(code));
    }

    public static String type(Object code) {
        return code == null ? "—" : TYPE.getOrDefault(String.valueOf(code), String.valueOf(code));
    }

    public static String str(Object v) {
        return v == null ? "—" : String.valueOf(v);
    }
}
