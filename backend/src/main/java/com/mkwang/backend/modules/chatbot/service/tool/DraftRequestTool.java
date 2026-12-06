package com.mkwang.backend.modules.chatbot.service.tool;

import com.mkwang.backend.modules.chatbot.dto.response.ChatActionResponse;
import com.mkwang.backend.modules.project.dto.response.ProjectOptionResponse;
import com.mkwang.backend.modules.project.entity.ProjectStatus;
import com.mkwang.backend.modules.project.service.ProjectQueryService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.web.util.UriComponentsBuilder;

import java.math.BigDecimal;
import java.util.*;

/**
 * Turns a spoken description into a draft request card. Nothing is created: the card opens the
 * "create request" form pre-filled, where the user reviews, attaches receipts and submits.
 */
@Component
@RequiredArgsConstructor
public class DraftRequestTool implements ChatTool {

    private final ProjectQueryService projectQueryService;

    @Override public String name() { return "draft_request"; }
    @Override public String description() {
        return "Soạn nháp một yêu cầu chi (tạm ứng / thanh toán chi phí / hoàn ứng) từ mô tả của người dùng và trả về thẻ mở "
                + "form tạo yêu cầu đã điền sẵn. Không tự gửi yêu cầu.";
    }
    @Override public Map<String, Object> parameters() {
        return Map.of("type", "OBJECT", "properties", Map.of(
                        "type", Map.of("type", "STRING", "enum", List.of("ADVANCE", "EXPENSE", "REIMBURSE")),
                        "amount", Map.of("type", "NUMBER", "description", "Số tiền VND"),
                        "description", Map.of("type", "STRING", "description", "Mô tả ngắn khoản chi"),
                        "project", Map.of("type", "STRING", "description", "Tên/mã dự án nếu người dùng nêu")),
                "required", List.of("type"));
    }
    @Override public Set<String> requiredAnyAuthority() { return Set.of("REQUEST_CREATE"); }
    @Override public String dataLabel() { return "tạo yêu cầu"; }

    @Override
    public ToolResult execute(Map<String, Object> args, ToolContext ctx) {
        String type = Optional.ofNullable(MyRequestsTool.parse(com.mkwang.backend.modules.request.entity.RequestType.class, args.get("type")))
                .map(Enum::name).filter(t -> List.of("ADVANCE", "EXPENSE", "REIMBURSE").contains(t)).orElse("EXPENSE");
        BigDecimal amount = toAmount(args.get("amount"));
        String description = args.get("description") == null ? null : String.valueOf(args.get("description")).strip();

        List<ProjectOptionResponse> projects = projectQueryService.getProjects(ctx.user(), ProjectStatus.ACTIVE);
        ProjectOptionResponse project = null;
        if (args.get("project") != null) {
            String q = BudgetTool.fold(String.valueOf(args.get("project")));
            project = projects.stream().filter(p -> BudgetTool.fold(p.name()).contains(q) || BudgetTool.fold(p.projectCode()).contains(q))
                    .findFirst().orElse(null);
        }
        if (project == null && projects.size() == 1) {
            project = projects.get(0);
        }

        Map<String, Object> draft = new LinkedHashMap<>();
        draft.put("type", type);
        if (amount != null) draft.put("amount", amount);
        if (description != null && !description.isBlank()) draft.put("description", description);
        if (project != null) {
            draft.put("projectId", project.id());
            draft.put("projectName", project.name());
            if (project.currentPhaseId() != null) draft.put("phaseId", project.currentPhaseId());
        }
        UriComponentsBuilder uri = UriComponentsBuilder.fromPath("/requests/new").queryParam("source", "assistant");
        draft.forEach((k, v) -> { if (!k.equals("projectName")) uri.queryParam(k, v); });
        String route = uri.encode().build().toUriString();

        String summary = ToolFormat.type(type) + (amount == null ? "" : " · " + ToolFormat.money(amount))
                + (project == null ? "" : " · " + project.name()) + (description == null ? "" : " · " + description);
        ChatActionResponse card = ChatActionResponse.builder().type(ChatActionResponse.Type.DRAFT_REQUEST)
                .label("Mở form " + ToolFormat.type(type) + " đã điền sẵn").summary(summary).amount(amount)
                .route(route).draft(draft).build();
        String text = "Mình đã soạn nháp yêu cầu **" + ToolFormat.type(type) + "**"
                + (amount == null ? "" : " " + ToolFormat.money(amount)) + (project == null ? "" : " cho dự án " + project.name())
                + ". Bấm thẻ bên dưới để mở form đã điền sẵn, kiểm tra" + ("ADVANCE".equals(type) ? "" : ", đính kèm hóa đơn")
                + " rồi tự gửi nhé — yêu cầu chưa được gửi.";
        return new ToolResult(Map.of("draft", draft), text, List.of(card));
    }

    static BigDecimal toAmount(Object raw) {
        if (raw == null) return null;
        if (raw instanceof Number n) return new BigDecimal(n.toString()).setScale(0, java.math.RoundingMode.HALF_UP);
        String digits = String.valueOf(raw).replaceAll("[^0-9]", "");
        return digits.isEmpty() ? null : new BigDecimal(digits);
    }
}
