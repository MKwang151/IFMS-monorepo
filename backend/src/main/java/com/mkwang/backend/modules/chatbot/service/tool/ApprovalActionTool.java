package com.mkwang.backend.modules.chatbot.service.tool;

import com.mkwang.backend.modules.chatbot.dto.response.ChatActionResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.*;

/**
 * Prepares (never performs) an approve / reject / disburse on one request of the user's queue.
 * The result is an action card; the business endpoint runs only when the user confirms it.
 */
@Component
@RequiredArgsConstructor
public class ApprovalActionTool implements ChatTool {

    private final ApprovalQueue approvalQueue;

    @Override public String name() { return "prepare_approval_action"; }
    @Override public String description() {
        return "Chuẩn bị thẻ xác nhận để người dùng tự bấm duyệt hoặc từ chối một yêu cầu trong hàng chờ của họ. "
                + "Không tự thực hiện hành động.";
    }
    @Override public Map<String, Object> parameters() {
        return Map.of("type", "OBJECT", "properties", Map.of(
                        "requestCode", Map.of("type", "STRING", "description", "Mã yêu cầu, ví dụ REQ-IT-1226-016"),
                        "decision", Map.of("type", "STRING", "enum", List.of("APPROVE", "REJECT"))),
                "required", List.of("requestCode", "decision"));
    }
    @Override public Set<String> requiredAnyAuthority() { return ApprovalQueue.APPROVER_AUTHORITIES; }
    @Override public String dataLabel() { return "quyền duyệt yêu cầu"; }

    @Override
    public ToolResult execute(Map<String, Object> args, ToolContext ctx) {
        String code = String.valueOf(args.getOrDefault("requestCode", "")).trim().toUpperCase(Locale.ROOT);
        String decision = "REJECT".equalsIgnoreCase(String.valueOf(args.get("decision"))) ? "REJECT" : "APPROVE";
        Optional<ApprovalQueue.Item> item = approvalQueue.pending(ctx, null).stream()
                .filter(i -> code.equalsIgnoreCase(i.requestCode())).findFirst();
        if (item.isEmpty()) {
            return ToolResult.of(Map.of("found", false, "requestCode", code),
                    "Mình không thấy yêu cầu **" + code + "** trong danh sách đang chờ bạn xử lý, nên không thể tạo thao tác "
                            + (decision.equals("REJECT") ? "từ chối" : "duyệt")
                            + ". Có thể yêu cầu đã được xử lý, không thuộc phạm vi của bạn, hoặc là yêu cầu do chính bạn tạo.");
        }
        List<ChatActionResponse> cards = approvalQueue.cardsFor(item.get(), decision);
        String verb = decision.equals("REJECT") ? "từ chối" : (ctx.has("REQUEST_PAYOUT") ? "giải ngân" : "duyệt");
        return new ToolResult(Map.of("found", true, "requestCode", code, "decision", decision),
                "Mình đã chuẩn bị thẻ " + verb + " cho **" + code + "** (" + ToolFormat.money(item.get().amount())
                        + "). Vui lòng kiểm tra và bấm xác nhận trên thẻ" + (decision.equals("REJECT") ? " (kèm lý do)" : "") + ".",
                cards);
    }
}
