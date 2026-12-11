package com.mkwang.backend.modules.project.service;
import com.mkwang.backend.common.exception.BadRequestException;
import com.mkwang.backend.modules.request.service.RequestExposureService;
import com.mkwang.backend.modules.project.entity.Project;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import java.math.BigDecimal;
@Service @RequiredArgsConstructor
public class ProjectFinancialGuard {
    private final RequestExposureService exposure;
    public BigDecimal unrecognized(Long projectId,Long phaseId,Long categoryId) {
        return exposure.get(projectId).stream()
                .filter(row->phaseId==null||phaseId.equals(row.phaseId()))
                .filter(row->categoryId==null||categoryId.equals(row.categoryId()))
                .map(row->row.committed().add(row.openAdvance())).reduce(BigDecimal.ZERO,BigDecimal::add);
    }
    public static BigDecimal projectLimitRemaining(Project project) {
        return project.getAvailableBudget().min(project.getTotalBudget().subtract(project.getTotalSpent()));
    }

    public BigDecimal commitmentAvailable(Project project) {
        return commitments(project).available();
    }

    public record Commitments(BigDecimal reserved, BigDecimal outstanding, BigDecimal available) {}

    public Commitments commitments(Project project) {
        BigDecimal reserved = BigDecimal.ZERO;
        BigDecimal outstanding = BigDecimal.ZERO;
        for (var row : exposure.get(project.getId())) {
            reserved = reserved.add(row.committed());
            outstanding = outstanding.add(row.openAdvance());
        }
        BigDecimal available = projectLimitRemaining(project).subtract(reserved).subtract(outstanding).max(BigDecimal.ZERO);
        return new Commitments(reserved, outstanding, available);
    }

    public void assertLimit(Long projectId,Long phaseId,Long categoryId,BigDecimal cost,BigDecimal limit) {
        if(limit.signum()<0||limit.compareTo(cost.add(unrecognized(projectId,phaseId,categoryId)))<0) {
            throw new BadRequestException("Hạn mức không đủ cho chi phí, cam kết và tạm ứng chưa quyết toán");
        }
    }
}
