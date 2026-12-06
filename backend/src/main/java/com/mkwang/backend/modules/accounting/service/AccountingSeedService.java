package com.mkwang.backend.modules.accounting.service;

import com.mkwang.backend.modules.accounting.entity.*;
import com.mkwang.backend.modules.accounting.entity.CompanyFund;
import com.mkwang.backend.modules.accounting.entity.PayrollPeriod;
import com.mkwang.backend.modules.accounting.entity.Payslip;
import com.mkwang.backend.modules.accounting.entity.PayslipStatus;
import com.mkwang.backend.modules.accounting.repository.CompanyFundRepository;
import com.mkwang.backend.modules.accounting.repository.PayrollPeriodRepository;
import com.mkwang.backend.modules.accounting.repository.PayslipRepository;
import java.util.*;
import java.util.List;
import java.util.Optional;
import org.springframework.data.domain.*;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;

/**
 * Ghi/đọc dữ liệu domain accounting cho bộ seed khởi tạo (config/DataInitializer, DataSeeder) —
 * seed gọi qua service của từng domain thay vì inject repository chéo domain. Không dùng cho nghiệp vụ.
 */
public interface AccountingSeedService {

    PayrollPeriod save(PayrollPeriod entity);

    boolean existsByMonthAndYear(Integer month, Integer year);

    Optional<PayrollPeriod> findByPeriodCode(String periodCode);

    Payslip save(Payslip entity);

    void deleteAllByPeriodId(Long periodId);

    boolean existsById(Long id);
}
