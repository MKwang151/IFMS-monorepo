package com.mkwang.backend.modules.chatbot.service.tool;

import com.mkwang.backend.modules.organization.dto.response.DepartmentBudgetResponse;
import com.mkwang.backend.modules.organization.service.DepartmentService;
import com.mkwang.backend.modules.project.dto.response.*;
import com.mkwang.backend.modules.project.service.CategoryBudgetService;
import com.mkwang.backend.modules.project.service.ManagerProjectService;
import com.mkwang.backend.modules.project.service.ProjectQueryService;
import com.mkwang.backend.modules.project.service.TeamLeaderProjectService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.text.Normalizer;
import java.util.*;

/**
 * Remaining budget within the user's scope: projects they belong to / lead / their department's
 * projects, the phases of a project, its category budgets, and department budgets for managers
 * (own department) or company-wide finance roles (all departments).
 */
@Component
@RequiredArgsConstructor
public class BudgetTool implements ChatTool {

    private final ProjectQueryService projectQueryService;
    private final TeamLeaderProjectService teamLeaderProjectService;
    private final ManagerProjectService managerProjectService;
    private final CategoryBudgetService categoryBudgetService;
    private final DepartmentService departmentService;

    private record ProjectRow(Long id, String code, String name, String status, BigDecimal total, BigDecimal available, BigDecimal spent) {
    }

    @Override public String name() { return "get_budget"; }
    @Override public String description() {
        return "Ngân sách còn lại trong phạm vi của người đang hỏi: dự án (tổng/đã chi/còn lại), các giai đoạn (phase) "
                + "và danh mục chi của dự án, ngân sách phòng ban (quản lý: phòng mình; CFO/kế toán: toàn công ty).";
    }
    @Override public Map<String, Object> parameters() {
        return Map.of("type", "OBJECT", "properties", Map.of(
                "project", Map.of("type", "STRING", "description", "Tên hoặc mã dự án (tùy chọn)")));
    }
    @Override public Set<String> requiredAnyAuthority() {
        return Set.of("PROJECT_VIEW_ACTIVE", "PROJECT_VIEW_ALL", "REQUEST_VIEW_DEPT", "DASHBOARD_VIEW_GLOBAL");
    }
    @Override public String dataLabel() { return "ngân sách"; }

    @Override
    public ToolResult execute(Map<String, Object> args, ToolContext ctx) {
        String query = args.get("project") == null ? null : String.valueOf(args.get("project"));
        Map<String, Object> data = new LinkedHashMap<>();
        StringBuilder text = new StringBuilder();

        // Department budgets
        if (ctx.has("DASHBOARD_VIEW_GLOBAL") || ctx.has("COMPANY_FUND_VIEW")) {
            List<DepartmentBudgetResponse> depts = departmentService.getDepartmentBudgetOverview();
            data.put("departments", depts);
            text.append("Ngân sách các phòng ban (còn lại / quota đã cấp):");
            depts.forEach(d -> text.append("\n- ").append(d.name()).append(": **").append(ToolFormat.money(d.totalAvailableBalance()))
                    .append("** / ").append(ToolFormat.money(d.totalProjectQuota())));
            text.append("\n\n");
        } else if (ctx.has("REQUEST_VIEW_DEPT")) {
            BigDecimal[] snap = managerProjectService.getDeptBudgetSnapshot(ctx.userId());
            Map<String, Object> dept = new LinkedHashMap<>();
            dept.put("totalProjectQuota", snap[0]);
            dept.put("totalAvailableBalance", snap[1]);
            data.put("myDepartment", dept);
            text.append("Phòng ban của bạn: còn **").append(ToolFormat.money(snap[1])).append("** chưa phân bổ trên tổng quota ")
                    .append(ToolFormat.money(snap[0])).append(".\n\n");
        }

        List<ProjectRow> projects = visibleProjects(ctx);
        List<ProjectRow> matched = query == null ? projects
                : projects.stream().filter(p -> matches(p, query)).toList();
        data.put("projects", matched);
        if (matched.isEmpty()) {
            text.append(query == null ? "Bạn chưa tham gia dự án nào." : "Không tìm thấy dự án \"" + query + "\" trong phạm vi của bạn.");
            return ToolResult.of(data, text.toString().strip());
        }
        text.append("Ngân sách dự án:");
        for (ProjectRow p : matched) {
            text.append("\n- ").append(p.name()).append(" (").append(p.code()).append("): còn **").append(ToolFormat.money(p.available()))
                    .append("** / tổng ").append(ToolFormat.money(p.total())).append(", đã chi ").append(ToolFormat.money(p.spent()));
        }

        // Phase + category detail for the single project in focus (asked for, or the only active one)
        List<ProjectRow> active = matched.stream().filter(p -> "ACTIVE".equals(p.status())).toList();
        ProjectRow focus = matched.size() == 1 ? matched.get(0) : (active.size() == 1 ? active.get(0) : null);
        if (focus != null) {
            try {
                ProjectPhasesResponse phases = projectQueryService.getProjectPhases(ctx.user(), focus.id(), null);
                List<Map<String, Object>> phaseRows = new ArrayList<>();
                text.append("\n\nCác giai đoạn của ").append(focus.name()).append(":");
                for (ProjectPhaseOptionResponse ph : phases.phases()) {
                    BigDecimal remaining = ph.budgetLimit() == null ? null
                            : ph.budgetLimit().subtract(ph.currentSpent() == null ? BigDecimal.ZERO : ph.currentSpent());
                    Map<String, Object> row = new LinkedHashMap<>();
                    row.put("phaseCode", ph.phaseCode());
                    row.put("name", ph.name());
                    row.put("status", ph.status());
                    row.put("budgetLimit", ph.budgetLimit());
                    row.put("currentSpent", ph.currentSpent());
                    row.put("remaining", remaining);
                    phaseRows.add(row);
                    text.append("\n- ").append(ph.name()).append(" [").append(ph.status()).append("]: còn **")
                            .append(ToolFormat.money(remaining)).append("** / ").append(ToolFormat.money(ph.budgetLimit()));
                }
                data.put("phases", phaseRows);
                if (phases.currentPhaseId() != null) {
                    List<Map<String, Object>> cats = categoryRows(ctx, focus.id(), phases.currentPhaseId());
                    if (!cats.isEmpty()) {
                        data.put("currentPhaseCategories", cats);
                        text.append("\n\nDanh mục chi của giai đoạn hiện tại (").append(phases.currentPhaseName()).append("):");
                        cats.forEach(c -> text.append("\n- ").append(c.get("categoryName")).append(": còn **")
                                .append(ToolFormat.money(c.get("remaining"))).append("**")
                                .append(c.get("budgetLimit") == null ? "" : " / " + ToolFormat.money(c.get("budgetLimit"))));
                    }
                }
            } catch (RuntimeException e) {
                // Phase detail is a bonus; the project-level numbers above are already correct
            }
        }
        return ToolResult.of(data, text.toString().strip());
    }

    private List<Map<String, Object>> categoryRows(ToolContext ctx, Long projectId, Long phaseId) {
        List<Map<String, Object>> rows = new ArrayList<>();
        if (ctx.has("PROJECT_BUDGET_ALLOCATE") || ctx.has("PROJECT_CATEGORY_MANAGE")) {
            for (CategoryBudgetItemResponse c : categoryBudgetService.getPhaseCategoryBudgets(projectId, phaseId, ctx.user()).categories()) {
                Map<String, Object> m = new LinkedHashMap<>();
                m.put("categoryName", c.categoryName());
                m.put("budgetLimit", c.budgetLimit());
                m.put("currentSpent", c.currentSpent());
                m.put("remaining", c.remaining());
                rows.add(m);
            }
        } else {
            for (ExpenseCategoryOptionResponse c : projectQueryService.getPhaseCategories(ctx.user(), phaseId).items()) {
                Map<String, Object> m = new LinkedHashMap<>();
                m.put("categoryName", c.name());
                m.put("remaining", categoryBudgetService.getRemainingBudget(phaseId, c.id()));
                rows.add(m);
            }
        }
        return rows;
    }

    private List<ProjectRow> visibleProjects(ToolContext ctx) {
        List<ProjectRow> rows = new ArrayList<>();
        if (ctx.has("REQUEST_APPROVE_TEAM_LEADER")) {
            teamLeaderProjectService.getLeaderProjects(ctx.user(), null, null, 1, 50).getItems().forEach(p -> rows.add(row(p)));
        } else if (ctx.has("REQUEST_VIEW_DEPT")) {
            managerProjectService.getDepartmentProjects(ctx.userId(), null, null, 1, 50).getItems().forEach(p -> rows.add(row(p)));
        } else {
            projectQueryService.getProjects(ctx.user(), null).forEach(p -> rows.add(new ProjectRow(p.id(), p.projectCode(), p.name(),
                    String.valueOf(p.status()), p.totalBudget(), p.availableBudget(), p.totalSpent())));
        }
        return rows;
    }

    private static ProjectRow row(ProjectSummaryResponse p) {
        return new ProjectRow(p.id(), p.projectCode(), p.name(), p.status(), p.totalBudget(), p.availableBudget(), p.totalSpent());
    }

    private static boolean matches(ProjectRow p, String query) {
        String q = fold(query);
        return fold(p.name()).contains(q) || fold(p.code()).contains(q) || q.contains(fold(p.code()))
                || Arrays.stream(q.split("\\s+")).filter(w -> w.length() >= 3).anyMatch(w -> fold(p.name()).contains(w));
    }

    static String fold(String s) {
        if (s == null) return "";
        return Normalizer.normalize(s, Normalizer.Form.NFD).replaceAll("\\p{M}", "").replace('đ', 'd').replace('Đ', 'D')
                .toLowerCase(Locale.ROOT);
    }
}
