package com.mkwang.backend.modules.chatbot.service.tool;

import com.mkwang.backend.modules.request.dto.response.AdvanceBalanceItem;
import com.mkwang.backend.modules.request.service.RequestService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.util.*;

@Component
@RequiredArgsConstructor
public class MyAdvancesTool implements ChatTool {

    private final RequestService requestService;

    @Override public String name() { return "get_my_outstanding_advances"; }
    @Override public String description() { return "Các khoản tạm ứng chưa hoàn (còn dư nợ) của người đang hỏi."; }
    @Override public Map<String, Object> parameters() { return Map.of(); }
    @Override public Set<String> requiredAnyAuthority() { return Set.of("REQUEST_VIEW_SELF"); }
    @Override public String dataLabel() { return "tạm ứng của bạn"; }

    @Override
    public ToolResult execute(Map<String, Object> args, ToolContext ctx) {
        List<AdvanceBalanceItem> all = requestService.getMyAdvanceBalances(ctx.userId());
        List<Map<String, Object>> items = new ArrayList<>();
        BigDecimal total = BigDecimal.ZERO;
        for (AdvanceBalanceItem a : all) {
            if (a.getRemainingAmount() == null || a.getRemainingAmount().signum() <= 0) continue;
            total = total.add(a.getRemainingAmount());
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("advanceBalanceId", a.getId());
            m.put("requestCode", a.getRequestCode());
            m.put("projectName", a.getProjectName());
            m.put("originalAmount", a.getOriginalAmount());
            m.put("remainingAmount", a.getRemainingAmount());
            m.put("status", a.getStatus());
            m.put("disbursedDate", a.getDisbursedDate());
            items.add(m);
        }
        Map<String, Object> data = Map.of("count", items.size(), "totalRemaining", total, "items", items);
        StringBuilder text = new StringBuilder();
        if (items.isEmpty()) {
            text.append("Bạn không có khoản tạm ứng nào chưa hoàn.");
        } else {
            text.append("Bạn có **").append(items.size()).append("** khoản tạm ứng chưa hoàn, tổng còn **")
                    .append(ToolFormat.money(total)).append("**:");
            for (Map<String, Object> m : items) {
                text.append("\n- ").append(m.get("requestCode")).append(" · còn ").append(ToolFormat.money(m.get("remainingAmount")))
                        .append(" / ").append(ToolFormat.money(m.get("originalAmount"))).append(" · ").append(ToolFormat.str(m.get("projectName")));
            }
            text.append("\n\nBạn có thể quyết toán bằng yêu cầu hoàn ứng (kèm hóa đơn) hoặc trả lại tiền mặt ở mục Tạm ứng.");
        }
        return ToolResult.of(data, text.toString());
    }
}
