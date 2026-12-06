package com.mkwang.backend.modules.chatbot.service.tool;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.mkwang.backend.modules.chatbot.dto.response.ChatActionResponse;
import com.mkwang.backend.modules.request.entity.RequestStatus;
import com.mkwang.backend.modules.request.service.RequestService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.util.*;

/**
 * The approval queue of the current user, read through the same RequestService methods (and
 * @PreAuthorize checks) the approval pages use, plus the action cards for each item.
 */
@Component
@RequiredArgsConstructor
public class ApprovalQueue {

    public record Item(Long id, String requestCode, String type, String status, BigDecimal amount,
                       String description, String requester, String scope, String role) {
    }

    private final RequestService requestService;
    private final ObjectMapper objectMapper;

    public static final Set<String> APPROVER_AUTHORITIES = Set.of(
            "REQUEST_APPROVE_TEAM_LEADER", "REQUEST_APPROVE_PROJECT_TOPUP", "REQUEST_APPROVE_DEPT_TOPUP", "REQUEST_PAYOUT");

    public List<Item> pending(ToolContext ctx, String search) {
        List<Item> items = new ArrayList<>();
        if (ctx.has("REQUEST_APPROVE_TEAM_LEADER")) {
            requestService.getTlApprovals(ctx.userId(), null, RequestStatus.PENDING, null, search, 0, 20).getItems()
                    .forEach(r -> items.add(toItem(r, "TEAM_LEADER")));
        }
        if (ctx.has("REQUEST_APPROVE_PROJECT_TOPUP")) {
            requestService.getManagerApprovals(ctx.userId(), RequestStatus.PENDING, search, 0, 20).getItems()
                    .forEach(r -> items.add(toItem(r, "MANAGER")));
        }
        if (ctx.has("REQUEST_APPROVE_DEPT_TOPUP")) {
            requestService.getCfoApprovals(RequestStatus.PENDING, search, 0, 20).getItems()
                    .forEach(r -> items.add(toItem(r, "CFO")));
        }
        if (ctx.has("REQUEST_PAYOUT")) {
            requestService.getAccountantDisbursements(null, search, 0, 20).getItems()
                    .forEach(r -> items.add(toItem(r, "ACCOUNTANT")));
        }
        // An approver never acts on their own request (segregation of duties) — the endpoints refuse it too
        String me = ctx.user().getFullName();
        items.removeIf(i -> me != null && me.equals(i.requester()) && !"ACCOUNTANT".equals(i.role()));
        return items;
    }

    public List<ChatActionResponse> cardsFor(Item item, String onlyDecision) {
        List<ChatActionResponse> cards = new ArrayList<>();
        String base = switch (item.role()) {
            case "TEAM_LEADER" -> "/api/v1/team-leader/approvals/" + item.id();
            case "MANAGER" -> "/api/v1/manager/approvals/" + item.id();
            case "CFO" -> "/api/v1/cfo/approvals/" + item.id();
            default -> "/api/v1/accountant/disbursements/" + item.id();
        };
        String summary = item.requestCode() + " · " + ToolFormat.type(item.type()) + " · " + ToolFormat.money(item.amount())
                + (item.requester() == null ? "" : " · " + item.requester());
        boolean accountant = "ACCOUNTANT".equals(item.role());
        if (onlyDecision == null || "APPROVE".equals(onlyDecision)) {
            if (accountant) {
                // Advances are paid out directly with the PIN; expenses need receipts verified on the detail page first
                if ("ADVANCE".equals(item.type()) || "ACCOUNTANT_VERIFIED".equals(item.status())) {
                    cards.add(ChatActionResponse.builder().type(ChatActionResponse.Type.DISBURSE)
                            .label("Giải ngân " + item.requestCode()).summary(summary).requestId(item.id())
                            .requestCode(item.requestCode()).amount(item.amount())
                            .endpoint(base + ("ACCOUNTANT_VERIFIED".equals(item.status()) ? "/pay" : "/disburse"))
                            .requiresPin(true).build());
                } else {
                    cards.add(navigate("Mở hồ sơ giải ngân " + item.requestCode(), "/accountant/disbursements/" + item.id(),
                            "Cần đối chiếu chứng từ trước khi chi trả."));
                }
            } else {
                cards.add(ChatActionResponse.builder().type(ChatActionResponse.Type.APPROVE)
                        .label("Duyệt " + item.requestCode()).summary(summary).requestId(item.id())
                        .requestCode(item.requestCode()).amount(item.amount()).endpoint(base + "/approve").build());
            }
        }
        if (onlyDecision == null || "REJECT".equals(onlyDecision)) {
            cards.add(ChatActionResponse.builder().type(ChatActionResponse.Type.REJECT)
                    .label("Từ chối " + item.requestCode()).summary(summary).requestId(item.id())
                    .requestCode(item.requestCode()).amount(item.amount()).endpoint(base + "/reject")
                    .requiresReason(true).build());
        }
        return cards;
    }

    public static ChatActionResponse navigate(String label, String route, String summary) {
        return ChatActionResponse.builder().type(ChatActionResponse.Type.NAVIGATE).label(label).route(route).summary(summary).build();
    }

    @SuppressWarnings("unchecked")
    private Item toItem(Object dto, String role) {
        Map<String, Object> m = objectMapper.convertValue(dto, Map.class);
        Object requester = m.get("requester");
        String requesterName = requester instanceof Map<?, ?> r ? (String) r.get("fullName") : (String) m.get("requesterName");
        Object project = m.get("project");
        String scope = project instanceof Map<?, ?> p ? (String) p.get("name")
                : (String) Optional.ofNullable(m.get("projectName")).orElse(m.get("departmentName"));
        Object amount = m.get("amount");
        return new Item(((Number) m.get("id")).longValue(), (String) m.get("requestCode"), String.valueOf(m.get("type")),
                String.valueOf(m.get("status")), amount == null ? null : new BigDecimal(String.valueOf(amount)),
                (String) m.get("description"), requesterName, scope, role);
    }
}
