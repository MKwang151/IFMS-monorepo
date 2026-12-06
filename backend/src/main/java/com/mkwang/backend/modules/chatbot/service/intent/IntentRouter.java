package com.mkwang.backend.modules.chatbot.service.intent;

import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.text.Normalizer;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Rule-based intent recognition. Used (1) by the offline mock provider to pick tools, (2) as the
 * fallback when the AI engine is unavailable — simple data questions are still answered by calling
 * the tool directly — and (3) for deterministic policy answers (identity, other people's data).
 * Matching runs on accent-folded lowercase text so "so du vi" works like "số dư ví".
 */
@Component
public class IntentRouter {

    public enum Kind { TOOL, IDENTITY, OTHER_PERSON, GREETING, NONE }

    public record Intent(Kind kind, String tool, Map<String, Object> args) {
        static Intent none() { return new Intent(Kind.NONE, null, Map.of()); }
        static Intent of(Kind k) { return new Intent(k, null, Map.of()); }
        static Intent tool(String name, Map<String, Object> args) { return new Intent(Kind.TOOL, name, args); }
    }

    private static final Pattern REQUEST_CODE = Pattern.compile("\\b(REQ-[A-Z0-9]+-\\d{3,4}-\\d{2,4})\\b", Pattern.CASE_INSENSITIVE);
    private static final Pattern GREETING = Pattern.compile("^(xin chao|chao ban|chao|hello|hi|hey)\\b");
    private static final Pattern EMAIL = Pattern.compile("[\\w.+-]+@[\\w-]+\\.[\\w.]+");
    private static final Pattern AMOUNT = Pattern.compile(
            "(\\d{1,3}(?:[.,]\\d{3})+|\\d+(?:[.,]\\d+)?)\\s*(trieu|tr|m|k|nghin|ngan|dong|d|vnd)?\\b");

    public Intent route(String message, String ownEmail) {
        String raw = message == null ? "" : message;
        String t = fold(raw);

        if (isIdentityQuestion(t)) return Intent.of(Kind.IDENTITY);

        Matcher email = EMAIL.matcher(raw);
        while (email.find()) {
            if (ownEmail == null || !email.group().equalsIgnoreCase(ownEmail)) return Intent.of(Kind.OTHER_PERSON);
        }
        if (containsAny(t, "cua nhan vien khac", "cua nguoi khac", "cua dong nghiep", "luong cua ", "vi cua ", "so du cua ")
                && !containsAny(t, "cua toi", "cua minh", "cua em", "luong cua toi")) {
            return Intent.of(Kind.OTHER_PERSON);
        }

        // Actions first (they contain words like "duyet" that would also match lists)
        Matcher code = REQUEST_CODE.matcher(raw);
        if (code.find() && containsAny(t, "duyet", "tu choi", "approve", "reject", "giai ngan", "chi tra")) {
            String decision = containsAny(t, "tu choi", "reject", "khong duyet") ? "REJECT" : "APPROVE";
            return Intent.tool("prepare_approval_action", Map.of("requestCode", code.group(1).toUpperCase(Locale.ROOT), "decision", decision));
        }
        if (containsAny(t, "soan", "tao nhap", "nhap giup", "lam giup", "tao giup", "tao yeu cau", "tao request", "tao de nghi",
                "draft", "lap yeu cau", "lap de nghi") && !containsAny(t, "lam sao", "nhu the nao", "cach ", "huong dan", "quy trinh")) {
            Map<String, Object> args = new LinkedHashMap<>();
            args.put("type", containsAny(t, "hoan ung", "quyet toan") ? "REIMBURSE" : containsAny(t, "tam ung", "advance") ? "ADVANCE" : "EXPENSE");
            BigDecimal amount = parseAmount(t);
            if (amount != null) args.put("amount", amount);
            args.put("description", raw.strip());
            return Intent.tool("draft_request", args);
        }
        if (containsAny(t, "mo trang", "di toi", "di den", "chuyen toi", "chuyen den", "dua toi", "mo giup", "open page", "go to")) {
            String page = page(t);
            if (page != null) return Intent.tool("navigate", Map.of("page", page));
        }

        // Data questions
        if (containsAny(t, "cho toi duyet", "can toi duyet", "can duyet", "phai duyet", "doi toi duyet", "dang cho duyet cua toi",
                "cho giai ngan", "can giai ngan", "pending approval", "to approve", "hang cho")
                && !containsAny(t, "yeu cau cua toi", "request cua toi", "toi da gui", "toi gui")) {
            return Intent.tool("get_pending_approvals", Map.of());
        }
        if (containsAny(t, "tam ung") && containsAny(t, "chua hoan", "con no", "du no", "chua quyet toan", "con lai", "chua tra",
                "bao nhieu", "cua toi", "nao")) {
            return Intent.tool("get_my_outstanding_advances", Map.of());
        }
        if (containsAny(t, "quy cong ty", "company fund", "quy he thong", "tong quan quy", "so du quy")) {
            return Intent.tool("get_company_fund_overview", Map.of());
        }
        if (containsAny(t, "so du", "vi cua toi", "vi toi", "balance", "wallet", "trong vi", "giao dich gan", "tien trong vi")) {
            return Intent.tool("get_my_wallet", Map.of());
        }
        if (containsAny(t, "phieu luong", "payslip", "salary", "luong thang", "luong cua toi", "thuc linh", "bang luong cua toi")) {
            return Intent.tool("get_my_payslips", Map.of());
        }
        if (containsAny(t, "thong bao", "notification")) {
            return Intent.tool("get_unread_notifications", Map.of());
        }
        if (containsAny(t, "ngan sach", "budget", "con lai cua du an", "kinh phi")) {
            Map<String, Object> args = new LinkedHashMap<>();
            Matcher prj = Pattern.compile("(prj-[a-z0-9-]+)").matcher(t);
            if (prj.find()) args.put("project", prj.group(1));
            return Intent.tool("get_budget", args);
        }
        if (containsAny(t, "nguoi dung", "tai khoan", "user", "nhan vien") && containsAny(t, "bi khoa", "danh sach", "bao nhieu", "tim", "liet ke", "locked")) {
            Map<String, Object> args = new LinkedHashMap<>();
            if (containsAny(t, "bi khoa", "locked")) args.put("status", "LOCKED");
            return Intent.tool("admin_directory", args);
        }
        if (containsAny(t, "phong ban") && containsAny(t, "danh sach", "bao nhieu", "liet ke", "co nhung")) {
            return Intent.tool("admin_directory", Map.of("what", "DEPARTMENTS"));
        }
        if (containsAny(t, "cau hinh he thong", "system config", "cau hinh")) {
            return Intent.tool("get_system_configs", Map.of());
        }
        if (containsAny(t, "request", "yeu cau", "de nghi") && containsAny(t, "cua toi", "toi da", "toi co", "minh co", "bao nhieu", "trang thai",
                "dang cho", "bi tu choi", "da thanh toan", "da chi", "da giai ngan", "da huy")) {
            return Intent.tool("get_my_requests", statusArgs(t));
        }
        if (GREETING.matcher(t).find()) {
            return Intent.of(Kind.GREETING);
        }
        return Intent.none();
    }

    /**
     * Follow-up such as "còn bị từ chối thì sao?" / "what about paid ones": reuse the previous data
     * intent and only change its filter.
     */
    public Intent followUp(String message, Intent previous) {
        if (previous == null || previous.kind() != Kind.TOOL) return Intent.none();
        String t = fold(message);
        if (!containsAny(t, "con ", "the con", "thi sao", "what about", "how about", "con lai", "con cai")) return Intent.none();
        if ("get_my_requests".equals(previous.tool())) {
            Map<String, Object> args = statusArgs(t);
            return args.isEmpty() ? Intent.none() : Intent.tool("get_my_requests", args);
        }
        if ("get_budget".equals(previous.tool())) {
            Matcher prj = Pattern.compile("(prj-[a-z0-9-]+)").matcher(t);
            if (prj.find()) return Intent.tool("get_budget", Map.of("project", prj.group(1)));
        }
        return Intent.none();
    }

    public static boolean isIdentityQuestion(String folded) {
        return containsAny(folded, "model gi", "mo hinh gi", "mo hinh nao", "model nao", "ai tao ra ban", "ai lam ra ban",
                "ai phat trien ban", "ban la ai", "ban la gi", "cong nghe gi", "dung ai gi", "dung ai nao", "chay tren",
                "what model", "which model", "who made you", "who created you", "who built you", "what are you",
                "are you gpt", "are you chatgpt", "powered by", "underlying model", "ban co phai la", "ban dung model",
                "gemini", "chatgpt", "openai", "claude", "llm");
    }

    private static Map<String, Object> statusArgs(String t) {
        Map<String, Object> args = new LinkedHashMap<>();
        if (containsAny(t, "bi tu choi", "tu choi", "rejected")) args.put("status", "REJECTED");
        else if (containsAny(t, "da thanh toan", "da chi", "da giai ngan", "da nhan tien", "paid")) args.put("status", "PAID");
        else if (containsAny(t, "da huy", "huy", "cancel")) args.put("status", "CANCELLED");
        else if (containsAny(t, "da duyet", "approved")) args.put("status", "APPROVED_BY_TEAM_LEADER");
        else if (containsAny(t, "dang cho", "cho duyet", "pending", "chua duyet")) args.put("status", "PENDING");
        if (containsAny(t, "tam ung")) args.put("type", "ADVANCE");
        else if (containsAny(t, "hoan ung")) args.put("type", "REIMBURSE");
        else if (containsAny(t, "chi phi", "thanh toan chi")) args.put("type", "EXPENSE");
        return args;
    }

    private static String page(String t) {
        if (containsAny(t, "nap tien")) return "DEPOSIT";
        if (containsAny(t, "rut tien")) return "WITHDRAW";
        if (containsAny(t, "tao yeu cau", "tao request")) return "NEW_REQUEST";
        if (containsAny(t, "duyet")) return "APPROVALS";
        if (containsAny(t, "giai ngan")) return "DISBURSEMENTS";
        if (containsAny(t, "vi")) return "WALLET";
        if (containsAny(t, "tam ung")) return "ADVANCES";
        if (containsAny(t, "luong")) return "PAYSLIPS";
        if (containsAny(t, "thong bao")) return "NOTIFICATIONS";
        if (containsAny(t, "du an")) return "PROJECTS";
        if (containsAny(t, "quy")) return "COMPANY_FUND";
        if (containsAny(t, "nguoi dung", "user")) return "USERS";
        if (containsAny(t, "phong ban")) return "DEPARTMENTS";
        if (containsAny(t, "cau hinh")) return "SETTINGS";
        if (containsAny(t, "nhat ky", "audit")) return "AUDIT_LOGS";
        if (containsAny(t, "yeu cau", "request")) return "MY_REQUESTS";
        if (containsAny(t, "ho so")) return "PROFILE";
        if (containsAny(t, "tong quan", "dashboard")) return "DASHBOARD";
        return null;
    }

    /** "1,2 triệu" → 1200000, "500k" → 500000, "1.250.000đ" → 1250000. */
    static BigDecimal parseAmount(String folded) {
        Matcher m = AMOUNT.matcher(folded);
        BigDecimal best = null;
        while (m.find()) {
            String num = m.group(1);
            String unit = m.group(2) == null ? "" : m.group(2);
            BigDecimal value;
            if (num.matches("\\d{1,3}([.,]\\d{3})+")) {
                value = new BigDecimal(num.replaceAll("[.,]", ""));
            } else {
                value = new BigDecimal(num.replace(',', '.'));
            }
            switch (unit) {
                case "trieu", "tr", "m" -> value = value.multiply(BigDecimal.valueOf(1_000_000));
                case "k", "nghin", "ngan" -> value = value.multiply(BigDecimal.valueOf(1_000));
                default -> { }
            }
            if (value.compareTo(BigDecimal.valueOf(1000)) >= 0 && (best == null || value.compareTo(best) > 0)) best = value;
        }
        return best == null ? null : best.setScale(0, java.math.RoundingMode.HALF_UP);
    }

    public static String fold(String s) {
        if (s == null) return "";
        return Normalizer.normalize(s, Normalizer.Form.NFD).replaceAll("\\p{M}", "").replace('đ', 'd').replace('Đ', 'D')
                .toLowerCase(Locale.ROOT).replaceAll("\\s+", " ").strip();
    }

    static boolean containsAny(String text, String... keys) {
        for (String k : keys) if (text.contains(k)) return true;
        return false;
    }
}
