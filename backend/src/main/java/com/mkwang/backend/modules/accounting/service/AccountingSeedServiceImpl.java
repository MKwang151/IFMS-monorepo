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
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class AccountingSeedServiceImpl implements AccountingSeedService {

    private final PayrollPeriodRepository payrollPeriodRepository;
    private final PayslipRepository payslipRepository;
    private final CompanyFundRepository companyFundRepository;

    @Override
    public PayrollPeriod save(PayrollPeriod entity) {
        return payrollPeriodRepository.save(entity);
    }

    @Override
    public boolean existsByMonthAndYear(Integer month, Integer year) {
        return payrollPeriodRepository.existsByMonthAndYear(month, year);
    }

    @Override
    public Optional<PayrollPeriod> findByPeriodCode(String periodCode) {
        return payrollPeriodRepository.findByPeriodCode(periodCode);
    }

    @Override
    public Payslip save(Payslip entity) {
        return payslipRepository.save(entity);
    }

    @Override
    public void deleteAllByPeriodId(Long periodId) {
        payslipRepository.deleteAllByPeriodId(periodId);
    }

    @Override
    public boolean existsById(Long id) {
        return companyFundRepository.existsById(id);
    }
}
