package com.mkwang.backend.modules.chatbot.service.tool;

import com.mkwang.backend.modules.chatbot.dto.response.ChatActionResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.*;

@Component
@RequiredArgsConstructor
public class PendingApprovalsTool implements ChatTool {

    private final ApprovalQueue approvalQueue;

    @Override public String name() { return "get_pending_approvals"; }
    @Override public String description() {
        return "Danh sách yêu cầu đang chờ chính người đang hỏi duyệt / giải ngân (theo vai trò: trưởng nhóm, quản lý, CFO, kế toán).";
    }
    @Override public Map<String, Object> parameters() { return Map.of(); }
    @Override public Set<String> requiredAnyAuthority() { return ApprovalQueue.APPROVER_AUTHORITIES; }
    @Override public String dataLabel() { return "danh sách chờ duyệt"; }

    @Override
    public ToolResult execute(Map<String, Object> args, ToolContext ctx) {
        List<ApprovalQueue.Item> items = approvalQueue.pending(ctx, null);
        List<Map<String, Object>> data = new ArrayList<>();
        List<ChatActionResponse> actions = new ArrayList<>();
        StringBuilder text = new StringBuilder();
        boolean accountant = ctx.has("REQUEST_PAYOUT");
        if (items.isEmpty()) {
            text.append(accountant ? "Hiện không có yêu cầu nào chờ bạn giải ngân." : "Hiện không có yêu cầu nào đang chờ bạn duyệt.");
        } else {
            text.append("Có **").append(items.size()).append("** yêu cầu đang chờ bạn ").append(accountant ? "giải ngân" : "duyệt").append(":");
        }
        for (ApprovalQueue.Item i : items) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("requestId", i.id());
            m.put("requestCode", i.requestCode());
            m.put("type", i.type());
            m.put("amount", i.amount());
            m.put("requester", i.requester());
            m.put("scope", i.scope());
            m.put("description", i.description());
            data.add(m);
            text.append("\n- ").append(i.requestCode()).append(" · ").append(ToolFormat.type(i.type())).append(" · ")
                    .append(ToolFormat.money(i.amount())).append(i.requester() == null ? "" : " · " + i.requester());
        }
        items.stream().limit(3).forEach(i -> actions.addAll(approvalQueue.cardsFor(i, null)));
        if (!items.isEmpty()) {
            text.append("\n\nBạn có thể bấm thẻ bên dưới để xử lý; thao tác chỉ thực hiện khi bạn xác nhận.");
        }
        return new ToolResult(Map.of("count", items.size(), "items", data), text.toString(), actions);
    }
}
