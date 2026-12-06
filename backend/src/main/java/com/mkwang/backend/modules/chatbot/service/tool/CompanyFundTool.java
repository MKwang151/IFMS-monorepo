package com.mkwang.backend.modules.chatbot.service.tool;

import com.mkwang.backend.modules.accounting.dto.response.ReconciliationReportResponse;
import com.mkwang.backend.modules.accounting.service.CompanyFundService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.*;

@Component
@RequiredArgsConstructor
public class CompanyFundTool implements ChatTool {

    private final CompanyFundService companyFundService;

    @Override public String name() { return "get_company_fund_overview"; }
    @Override public String description() {
        return "Tổng quan quỹ công ty (chỉ CFO/kế toán): số dư quỹ, tiền nằm ở ví phòng ban/dự án/nhân viên, "
                + "kiểm tra toàn vẹn hệ thống và chênh lệch với sao kê ngân hàng.";
    }
    @Override public Map<String, Object> parameters() { return Map.of(); }
    @Override public Set<String> requiredAnyAuthority() { return Set.of("COMPANY_FUND_VIEW"); }
    @Override public String dataLabel() { return "quỹ công ty"; }

    @Override
    public ToolResult execute(Map<String, Object> args, ToolContext ctx) {
        ReconciliationReportResponse r = companyFundService.getReconciliationReport();
        String health = companyFundService.getCompanyFund().getFundHealth();
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("companyFundBalance", r.getCompanyFundBalance());
        data.put("fundHealth", health);
        data.put("totalDepartmentWallets", r.getTotalDeptWallets());
        data.put("totalProjectWallets", r.getTotalProjectWallets());
        data.put("totalUserWallets", r.getTotalUserWallets());
        data.put("systemIntegrityValid", r.isSystemIntegrityValid());
        data.put("systemDiscrepancy", r.getSystemDiscrepancy());
        data.put("externalBankBalance", r.getExternalBankBalance());
        data.put("bankDiscrepancy", r.getBankDiscrepancy());
        String text = "Quỹ công ty hiện có **" + ToolFormat.money(r.getCompanyFundBalance()) + "** (tình trạng: " + health + ")."
                + "\n- Ví phòng ban: " + ToolFormat.money(r.getTotalDeptWallets())
                + "\n- Ví dự án: " + ToolFormat.money(r.getTotalProjectWallets())
                + "\n- Ví nhân viên: " + ToolFormat.money(r.getTotalUserWallets())
                + "\n- Toàn vẹn hệ thống: " + (r.isSystemIntegrityValid() ? "khớp" : "LỆCH " + ToolFormat.money(r.getSystemDiscrepancy()))
                + (r.getBankDiscrepancy() == null ? "" : "\n- Chênh lệch với sao kê ngân hàng: " + ToolFormat.money(r.getBankDiscrepancy()));
        return ToolResult.of(data, text);
    }
}
