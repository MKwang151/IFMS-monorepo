package com.mkwang.backend.modules.chatbot.service.tool;

import com.mkwang.backend.common.dto.PageResponse;
import com.mkwang.backend.modules.request.dto.response.RequestSummaryResponse;
import com.mkwang.backend.modules.request.entity.RequestStatus;
import com.mkwang.backend.modules.request.entity.RequestType;
import com.mkwang.backend.modules.request.service.RequestService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.*;

@Component
@RequiredArgsConstructor
public class MyRequestsTool implements ChatTool {

    private static final List<RequestStatus> OVERVIEW = List.of(RequestStatus.PENDING, RequestStatus.APPROVED_BY_TEAM_LEADER,
            RequestStatus.APPROVED_BY_MANAGER, RequestStatus.PAID, RequestStatus.REJECTED, RequestStatus.CANCELLED);

    private final RequestService requestService;

    @Override public String name() { return "get_my_requests"; }
    @Override public String description() {
        return "Các yêu cầu (request) do chính người đang hỏi tạo: số lượng theo trạng thái và danh sách gần nhất. "
                + "Lọc tùy chọn theo trạng thái và loại.";
    }
    @Override public Map<String, Object> parameters() {
        return Map.of("type", "OBJECT", "properties", Map.of(
                "status", Map.of("type", "STRING", "description", "Trạng thái cần lọc",
                        "enum", OVERVIEW.stream().map(Enum::name).toList()),
                "type", Map.of("type", "STRING", "description", "Loại request",
                        "enum", List.of("ADVANCE", "EXPENSE", "REIMBURSE", "PROJECT_TOPUP", "DEPARTMENT_TOPUP"))));
    }
    @Override public Set<String> requiredAnyAuthority() { return Set.of("REQUEST_VIEW_SELF"); }
    @Override public String dataLabel() { return "yêu cầu của bạn"; }

    @Override
    public ToolResult execute(Map<String, Object> args, ToolContext ctx) {
        RequestStatus status = parse(RequestStatus.class, args.get("status"));
        RequestType type = parse(RequestType.class, args.get("type"));
        Map<String, Object> data = new LinkedHashMap<>();
        StringBuilder text = new StringBuilder();

        if (status == null) {
            Map<String, Long> counts = new LinkedHashMap<>();
            for (RequestStatus s : OVERVIEW) {
                long n = requestService.getMyRequests(ctx.userId(), type, s, null, 1, 1).getTotal();
                if (n > 0) counts.put(s.name(), n);
            }
            data.put("countsByStatus", counts);
            text.append("Tổng quan yêu cầu").append(type == null ? "" : " " + ToolFormat.type(type.name())).append(" của bạn:");
            if (counts.isEmpty()) text.append(" chưa có yêu cầu nào.");
            counts.forEach((k, v) -> text.append("\n- ").append(ToolFormat.status(k)).append(": **").append(v).append("**"));
        }
        PageResponse<RequestSummaryResponse> page = requestService.getMyRequests(ctx.userId(), type, status, null, 1, 10);
        List<Map<String, Object>> items = new ArrayList<>();
        for (RequestSummaryResponse r : page.getItems()) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", r.getId());
            m.put("requestCode", r.getRequestCode());
            m.put("type", r.getType());
            m.put("status", r.getStatus());
            m.put("amount", r.getAmount());
            m.put("description", r.getDescription());
            m.put("projectName", r.getProjectName());
            items.add(m);
        }
        data.put("total", page.getTotal());
        data.put("items", items);
        if (status != null) {
            text.append("Bạn có **").append(page.getTotal()).append("** yêu cầu ")
                    .append(type == null ? "" : ToolFormat.type(type.name()) + " ")
                    .append("ở trạng thái \"").append(ToolFormat.status(status.name())).append("\"")
                    .append(page.getTotal() == 0 ? "." : ":");
        } else if (!items.isEmpty()) {
            text.append("\n\nGần nhất:");
        }
        for (Map<String, Object> m : items) {
            text.append("\n- ").append(m.get("requestCode")).append(" · ").append(ToolFormat.type(String.valueOf(m.get("type"))))
                    .append(" · ").append(ToolFormat.money(m.get("amount"))).append(" · ").append(ToolFormat.status(String.valueOf(m.get("status"))));
        }
        return ToolResult.of(data, text.toString());
    }

    static <E extends Enum<E>> E parse(Class<E> type, Object raw) {
        if (raw == null || String.valueOf(raw).isBlank()) return null;
        try {
            return Enum.valueOf(type, String.valueOf(raw).trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            return null;
        }
    }
}
