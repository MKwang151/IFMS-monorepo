package com.mkwang.backend.modules.chatbot.service.tool;

import com.mkwang.backend.modules.accounting.dto.response.PayslipListItemResponse;
import com.mkwang.backend.modules.accounting.service.PayslipService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.*;

@Component
@RequiredArgsConstructor
public class MyPayslipsTool implements ChatTool {

    private final PayslipService payslipService;

    @Override public String name() { return "get_my_payslips"; }
    @Override public String description() { return "Phiếu lương của chính người đang hỏi (kỳ lương, thực lĩnh, trạng thái)."; }
    @Override public Map<String, Object> parameters() { return Map.of(); }
    @Override public Set<String> requiredAnyAuthority() { return Set.of("PAYROLL_VIEW_SELF"); }
    @Override public String dataLabel() { return "phiếu lương của bạn"; }

    @Override
    public ToolResult execute(Map<String, Object> args, ToolContext ctx) {
        List<Map<String, Object>> items = new ArrayList<>();
        for (PayslipListItemResponse p : payslipService.getMyPayslips(ctx.userId(), null, null, 1, 6).getItems()) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("payslipId", p.getId());
            m.put("payslipCode", p.getPayslipCode());
            m.put("periodName", p.getPeriodName());
            m.put("finalNetSalary", p.getFinalNetSalary());
            m.put("status", p.getStatus());
            items.add(m);
        }
        StringBuilder text = new StringBuilder();
        if (items.isEmpty()) {
            text.append("Bạn chưa có phiếu lương nào.");
        } else {
            text.append("Phiếu lương gần đây của bạn:");
            for (Map<String, Object> m : items) {
                text.append("\n- ").append(m.get("periodName")).append(" · thực lĩnh **")
                        .append(ToolFormat.money(m.get("finalNetSalary"))).append("** · ").append(m.get("status"));
            }
        }
        return ToolResult.of(Map.of("items", items), text.toString());
    }
}
