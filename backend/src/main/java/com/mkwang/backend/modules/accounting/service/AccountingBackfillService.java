package com.mkwang.backend.modules.accounting.service;
import com.mkwang.backend.common.exception.*;
import com.mkwang.backend.modules.accounting.dto.request.BackfillJournalBatchRequest;
import com.mkwang.backend.modules.accounting.dto.request.BackfillJournalBatchRequest.OperationRequest;
import com.mkwang.backend.modules.accounting.dto.response.BackfillJournalPreviewResponse;
import com.mkwang.backend.modules.accounting.dto.response.BackfillJournalPreviewResponse.OperationResponse;
import com.mkwang.backend.modules.accounting.entity.*;
import com.mkwang.backend.modules.accounting.repository.*;
import com.mkwang.backend.modules.auth.security.UserDetailsAdapter;
import com.mkwang.backend.modules.request.entity.*;
import com.mkwang.backend.modules.request.dto.response.AdvanceSettlementAllocationResponse;
import com.mkwang.backend.modules.request.service.RequestHistoricalEvidenceService;
import com.mkwang.backend.modules.wallet.entity.*;
import com.mkwang.backend.modules.wallet.service.WalletFinancialEvidenceService;
import jakarta.persistence.*;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.transaction.annotation.Transactional;
import java.math.BigDecimal;
import java.util.*;

@Service @RequiredArgsConstructor
public class AccountingBackfillService {
    private final AccountingJournalRepository journals;private final PayslipRepository payslips;
    private final RequestHistoricalEvidenceService sources;private final WalletFinancialEvidenceService wallets;
    private final AccountingJournalService accounting;private final FinancialDocumentService documents;private final BankEvidenceService bank;
    @PersistenceContext private EntityManager em;
    private record Prepared(OperationRequest input,Request request,AdvanceBalance advance,Payslip payslip,Transaction transaction,BigDecimal amount,String code,boolean recorded) {}
    @Transactional(readOnly=true) @PreAuthorize("hasAuthority('PAYROLL_MANAGE')")
    public com.mkwang.backend.common.dto.PageResponse<com.mkwang.backend.modules.request.dto.response.HistoricalAdvanceResponse>
            employeeAdvances(Long employeeId, String search, int page, int size) {
        return sources.employeeAdvances(employeeId, search, page, size);
    }
    @Transactional(readOnly=true) @PreAuthorize("hasAuthority('PAYROLL_MANAGE')")
    public List<Map<String,Object>> candidates(String search) {
        if(search==null||search.trim().length()<3) return List.of();
        search=search.trim();
        var result=new ArrayList<Map<String,Object>>();
        for(var r:sources.historicalRequests(search,500)) {
            List<AccountingJournalEvent> events = switch (r.type()) {
                case "ADVANCE" -> List.of(AccountingJournalEvent.ADVANCE_DISBURSED);
                case "EXPENSE" -> "PAID".equals(r.status())
                        ? List.of(AccountingJournalEvent.EXPENSE_VERIFIED, AccountingJournalEvent.EXPENSE_PAID)
                        : List.of(AccountingJournalEvent.EXPENSE_VERIFIED);
                case "REIMBURSE" -> List.of(AccountingJournalEvent.REIMBURSE_SETTLED);
                case "DEPARTMENT_TOPUP" -> List.of(AccountingJournalEvent.DEPARTMENT_ALLOCATION);
                case "PROJECT_TOPUP" -> List.of(AccountingJournalEvent.PROJECT_ALLOCATION);
                default -> List.of();
            };
            for (var event : events) {
                if (requestJournal(event, r.requestId()).isPresent()) continue;
                var date = r.type().equals("EXPENSE") ? sources.expenseEventDate(r.requestId(),
                        event == AccountingJournalEvent.EXPENSE_PAID) : r.businessDate();
                result.add(com.mkwang.backend.modules.spreadsheet.service.ExcelValues.values(
                        "kind","REQUEST","sourceId",r.requestId(),"code",r.requestCode(),"event",event.name(),
                        "amount",r.approvedAmount(),"businessDate",date,"employee",r.employeeName(),
                        "documents",event == AccountingJournalEvent.EXPENSE_PAID ? List.of() : r.documents()));
            }
        }
        for(var row:wallets.historicalTransactions(search,500)) if(journals.findByEventTypeAndSourceTypeAndSourceId(AccountingJournalEvent.valueOf((String)row.get("event")),"TRANSACTION",row.get("sourceId").toString()).isEmpty())result.add(row);
        var payrollPage=payslips.findHistoricalAccountingSources(search,org.springframework.data.domain.PageRequest.of(0,501));
        if(payrollPage.getTotalElements()>500)throw new BadRequestException("Có quá nhiều phiếu lương trùng mã tìm kiếm; nhập mã cụ thể hơn");
        for(var p:payrollPage)
            if(p.getStatus()==PayslipStatus.PAID && journals.findByEventTypeAndSourceTypeAndSourceId(AccountingJournalEvent.PAYROLL_SETTLEMENT,"PAYSLIP",p.getId().toString()).isEmpty())
                result.add(com.mkwang.backend.modules.spreadsheet.service.ExcelValues.values("kind","PAYSLIP","sourceId",p.getId(),"code",p.getPayslipCode(),"event","PAYROLL_SETTLEMENT","amount",p.getBaseSalary().add(p.getBonus()).add(p.getAllowance()),"advanceDeduct",p.getAdvanceDeduct(),"employeeId",p.getUser().getId(),"employee",p.getUser().getFullName(),"businessDate",p.getPaymentDate()==null?null:p.getPaymentDate().toLocalDate().toString(),"documents",List.of()));
        if(result.size()>500)throw new BadRequestException("Có quá nhiều nguồn lịch sử; nhập mã cụ thể hơn");
        return result;
    }
    @Transactional
    @PreAuthorize("hasAuthority('PAYROLL_MANAGE')")
    public BackfillJournalPreviewResponse preview(BackfillJournalBatchRequest input) {return inspect(input,false);}
    @Transactional
    @PreAuthorize("hasAuthority('PAYROLL_MANAGE')")
    public BackfillJournalPreviewResponse commit(BackfillJournalBatchRequest input) {
        em.createNativeQuery("SELECT pg_advisory_xact_lock(89654322)").getSingleResult();
        if(input.operations().stream().anyMatch(op->op.event()==AccountingJournalEvent.PAYROLL_SETTLEMENT))
            em.createNativeQuery("SELECT pg_advisory_xact_lock(89654321)").getSingleResult();
        input.operations().stream().map(op -> java.time.YearMonth.from(op.postingDate()).toString())
                .distinct().sorted().forEach(period -> em.createNativeQuery(
                        "SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))")
                        .setParameter("key", "IFMS_ACCOUNTING_PERIOD:" + period).getSingleResult());
        return inspect(input,true);
    }
    private BackfillJournalPreviewResponse inspect(BackfillJournalBatchRequest batch,boolean commit) {
        if(!batch.acknowledgeHistoricalEvidence())throw new BadRequestException("Cần xác nhận đã đối chiếu ý nghĩa nghiệp vụ và chứng từ lịch sử");
        if (batch.operations().isEmpty()) throw new BadRequestException("Cần chọn ít nhất một nguồn");
        var cutover = (java.time.LocalDateTime) em.createNativeQuery("""
                SELECT MIN(created_at) AT TIME ZONE 'Asia/Ho_Chi_Minh' FROM accounting_journals
                WHERE event_type='OPENING_BALANCE'
                """,java.time.LocalDateTime.class).getSingleResult();
        List<String> errors=new ArrayList<>();List<Prepared> prepared=new ArrayList<>();Set<String> unique=new HashSet<>();
        Map<Long,BigDecimal> advanceEffects=new HashMap<>();Map<Long,BigDecimal> legacyOffsets=new HashMap<>();
        for(var input:batch.operations()) {
            try {
                if(!unique.add(input.event()+":"+input.sourceId()))throw new BadRequestException("Nguồn bị chọn trùng trong lô");
                var source=prepare(input,commit);prepared.add(source);
                if(source.recorded())continue;
                if (cutover != null) checkPostOpeningSource(input, cutover);
                checkPostingPeriod(input);
                if(source.advance()!=null)advanceEffects.merge(source.advance().getId(),input.event()==AccountingJournalEvent.ADVANCE_DISBURSED?source.amount():source.amount().negate(),BigDecimal::add);
                if(source.payslip()!=null&&source.payslip().getAdvanceDeduct().signum()>0) {
                    for(var allocation:input.payrollAllocations()) {
                        advanceEffects.merge(allocation.advanceBalanceId(),allocation.amount().negate(),BigDecimal::add);
                        if (cutover == null) legacyOffsets.merge(allocation.advanceBalanceId(),allocation.amount(),BigDecimal::add);
                    }
                }
            } catch(BaseException error){errors.add(input.event()+" · "+input.sourceId()+": "+error.getMessage());}
        }
        checkExpensePairs(prepared, errors);
        for(var effect:advanceEffects.entrySet()) {
            var advance=sources.advance(effect.getKey());
            BigDecimal recorded=(BigDecimal)em.createNativeQuery("SELECT COALESCE(SUM(debit_amount-credit_amount),0) FROM accounting_journal_lines WHERE advance_balance_id=:id AND account_code='ADVANCE_RECEIVABLE'")
                    .setParameter("id",effect.getKey()).getSingleResult();
            if(recorded.add(effect.getValue()).compareTo(advance.getRemainingAmount())!=0) errors.add("Tạm ứng "+advance.getAdvanceRequest().getRequestCode()+": lô chưa đủ chứng cứ để khớp toàn bộ giải ngân/quyết toán/hoàn tiền/khấu trừ với dư hiện tại");
            if(legacyOffsets.getOrDefault(effect.getKey(),BigDecimal.ZERO).compareTo(advance.getLegacyUnclassifiedAmount())>0) errors.add("Tạm ứng "+advance.getAdvanceRequest().getRequestCode()+": không đủ lịch sử chưa phân loại để xác nhận payroll");
        }
        var rows=prepared.stream().map(p->new OperationResponse(p.input().event().name(),p.input().sourceId(),p.code(),p.amount(),p.recorded())).toList();
        if(!errors.isEmpty()||!commit)return new BackfillJournalPreviewResponse(errors.isEmpty(),rows,errors);
        Long actor=((UserDetailsAdapter)SecurityContextHolder.getContext().getAuthentication().getPrincipal()).getUser().getId();
        // Source events are ordered before settlement events; all write or none do.
        for(var source:prepared.stream().sorted(Comparator.comparingInt(p -> switch (p.input().event()) { case ADVANCE_DISBURSED, EXPENSE_VERIFIED -> 0; default -> 1; })).toList()) {
            if(source.recorded())continue;
            var input=source.input();
            try(var ignored=AccountingPostingContext.open(input.postingDate(),input.businessDate(),input.evidenceRef(),input.payrollAllocations())) {
                switch(input.event()) {
                    case ADVANCE_DISBURSED -> accounting.recordAdvanceDisbursed(source.request(),source.advance(),source.transaction());
                    case EXPENSE_VERIFIED -> {
                        if (!documents.hasAllocation(source.request().getId(),source.amount()))
                            documents.allocate(source.request().getId(),source.amount(),actor,input.documents());
                        accounting.recordExpenseVerified(source.request());
                    }
                    case EXPENSE_PAID -> accounting.recordExpensePaid(source.request(),source.transaction());
                    case REIMBURSE_SETTLED -> {
                        if(!documents.hasAllocation(source.request().getId(),source.amount()))documents.allocate(source.request().getId(),source.amount(),actor,input.documents());
                        accounting.recordReimburseSettled(source.request(),source.advance());
                    }
                    case DEPARTMENT_ALLOCATION -> accounting.recordDepartmentAllocation(source.request(),source.transaction(),source.request().getRequester().getDepartment().getName());
                    case PROJECT_ALLOCATION -> accounting.recordProjectAllocation(source.request(),source.transaction(),source.request().getProject().getDepartment().getName());
                    case ADVANCE_RETURNED -> accounting.recordAdvanceReturned(source.advance(),source.transaction(),source.amount(),source.transaction().getDescription());
                    case SYSTEM_TOPUP -> accounting.recordSystemTopup(source.transaction());
                    case PAYROLL_SETTLEMENT -> {
                        var allocations=input.payrollAllocations()==null?List.<AdvanceSettlementAllocationResponse>of():input.payrollAllocations().stream()
                                .map(a->new AdvanceSettlementAllocationResponse(a.advanceBalanceId(),a.amount())).toList();
                        if (cutover == null) for(var allocation:allocations)sources.classifyPayroll(allocation.advanceBalanceId(),source.payslip().getUser().getId(),allocation.amount());
                        accounting.recordPayrollSettlement(source.payslip(),source.transaction(),allocations);
                    }
                    default -> throw new BadRequestException("Loại nguồn lịch sử không được hỗ trợ");
                }
            }
        }
        return new BackfillJournalPreviewResponse(true,rows,List.of());
    }
    private Prepared prepare(OperationRequest input,boolean lock) {
        String sourceType=switch(input.event()){case SYSTEM_TOPUP,ADVANCE_RETURNED->"TRANSACTION";case PAYROLL_SETTLEMENT->"PAYSLIP";default->"REQUEST";};
        boolean recorded=journals.findByEventTypeAndSourceTypeAndSourceId(input.event(),sourceType,input.sourceId().toString()).isPresent();
        Request request=null;AdvanceBalance advance=null;Payslip payslip=null;Transaction transaction=null;BigDecimal amount;String code;
        if("REQUEST".equals(sourceType)) {
            request=sources.require(input.sourceId(),lock);amount=request.getApprovedAmount();code=request.getRequestCode();
            RequestType expected=switch(input.event()){case ADVANCE_DISBURSED->RequestType.ADVANCE;case EXPENSE_VERIFIED,EXPENSE_PAID->RequestType.EXPENSE;case REIMBURSE_SETTLED->RequestType.REIMBURSE;case DEPARTMENT_ALLOCATION->RequestType.DEPARTMENT_TOPUP;case PROJECT_ALLOCATION->RequestType.PROJECT_TOPUP;default->throw new BadRequestException("Sự kiện không hợp lệ cho request");};
            if(request.getType()!=expected)throw new BadRequestException("Loại yêu cầu không khớp sự kiện");
            if(request.getStatus()==RequestStatus.ACCOUNTANT_VERIFIED&&request.getType()!=RequestType.EXPENSE)throw new BadRequestException("Nguồn chưa hoàn tất");
            if(input.event()==AccountingJournalEvent.ADVANCE_DISBURSED)advance=sources.advanceForRequest(request.getId());
            if(input.event()==AccountingJournalEvent.REIMBURSE_SETTLED) {
                if(request.getAdvanceBalance()==null)throw new BadRequestException("Thiếu liên kết tạm ứng");
                advance=sources.advance(request.getAdvanceBalance().getId());
            }
            if (input.event() == AccountingJournalEvent.EXPENSE_PAID && request.getStatus() != RequestStatus.PAID)
                throw new BadRequestException("Hoàn chi chưa được thanh toán");
            boolean needsCost = input.event() == AccountingJournalEvent.REIMBURSE_SETTLED
                    || input.event() == AccountingJournalEvent.EXPENSE_VERIFIED;
            if(!recorded&&needsCost&&!documents.hasAllocation(request.getId(),amount))validateDocuments(request,amount,input);
            if (!recorded && request.getStatus() == RequestStatus.PAID && !needsCost) {
                var fromType=request.getType()==RequestType.DEPARTMENT_TOPUP?WalletOwnerType.COMPANY_FUND:request.getType()==RequestType.PROJECT_TOPUP?WalletOwnerType.DEPARTMENT:WalletOwnerType.PROJECT;
                Long fromId=fromType==WalletOwnerType.COMPANY_FUND?1L:fromType==WalletOwnerType.DEPARTMENT?request.getProject().getDepartment().getId():request.getProject().getId();
                var toType=request.getType()==RequestType.DEPARTMENT_TOPUP?WalletOwnerType.DEPARTMENT:request.getType()==RequestType.PROJECT_TOPUP?WalletOwnerType.PROJECT:WalletOwnerType.USER;
                Long toId=toType==WalletOwnerType.DEPARTMENT?request.getRequester().getDepartment().getId():toType==WalletOwnerType.PROJECT?request.getProject().getId():request.getRequester().getId();
                var type=request.getType()==RequestType.DEPARTMENT_TOPUP?TransactionType.DEPT_QUOTA_ALLOCATION:request.getType()==RequestType.PROJECT_TOPUP?TransactionType.PROJECT_QUOTA_ALLOCATION:TransactionType.REQUEST_PAYMENT;
                transaction=wallets.requireTransfer(ReferenceType.REQUEST,request.getId(),type,amount,fromType,fromId,toType,toId);
            }
        } else if("PAYSLIP".equals(sourceType)) {
            payslip=payslips.findById(input.sourceId()).orElseThrow(()->new BadRequestException("Không có phiếu lương"));
            if(payslip.getStatus()!=PayslipStatus.PAID)throw new BadRequestException("Phiếu lương chưa chi hoặc đã đảo");
            if(payslip.getBaseSalary()==null||payslip.getBonus()==null||payslip.getAllowance()==null||payslip.getDeduction()==null||payslip.getAdvanceDeduct()==null||payslip.getFinalNetSalary()==null)
                throw new BadRequestException("Nguồn lương thiếu thành phần; cần xác minh, không mặc định bằng 0");
            if(input.payrollAllocations()!=null) {
                Set<Long> used=new HashSet<>();
                for(var allocation:input.payrollAllocations()) {
                    if(!used.add(allocation.advanceBalanceId())||!sources.advance(allocation.advanceBalanceId()).getUser().getId().equals(payslip.getUser().getId()))
                        throw new BadRequestException("Phân bổ tạm ứng bị trùng hoặc khác nhân viên trên phiếu lương");
                }
            }
            amount=payslip.getBaseSalary().add(payslip.getBonus()).add(payslip.getAllowance());code=payslip.getPayslipCode();
            if(amount.subtract(payslip.getDeduction()).subtract(payslip.getAdvanceDeduct()).compareTo(payslip.getFinalNetSalary())!=0)throw new BadRequestException("Phiếu lương không cân bằng");
            BigDecimal allocated=input.payrollAllocations()==null?BigDecimal.ZERO:input.payrollAllocations().stream().map(a->a.amount()).reduce(BigDecimal.ZERO,BigDecimal::add);
            if(!recorded&&allocated.compareTo(payslip.getAdvanceDeduct())!=0)throw new BadRequestException("Cần chứng cứ phân bổ khấu trừ tới từng tạm ứng; không suy diễn FIFO lịch sử");
            if(payslip.getFinalNetSalary().signum()>0)transaction=wallets.requireTransfer(ReferenceType.PAYSLIP,payslip.getId(),TransactionType.PAYSLIP_PAYMENT,payslip.getFinalNetSalary(),WalletOwnerType.COMPANY_FUND,1L,WalletOwnerType.USER,payslip.getUser().getId());
        } else {
            transaction=wallets.transaction(input.sourceId());amount=transaction.getAmount();code=transaction.getTransactionCode();
            if(transaction.getStatus()!=TransactionStatus.SUCCESS)throw new BadRequestException("Giao dịch chưa thành công");
            if(input.event()==AccountingJournalEvent.SYSTEM_TOPUP) {
                if(transaction.getType()!=TransactionType.SYSTEM_TOPUP||!bank.hasBookedMatch(transaction.getId()))throw new BadRequestException("Nạp quỹ cần sao kê BOOKED đã được đối chiếu");
            } else {
                if(transaction.getType()!=TransactionType.ADVANCE_RETURN||transaction.getReferenceType()!=ReferenceType.ADVANCE_BALANCE)throw new BadRequestException("Giao dịch không phải hoàn tạm ứng có tham chiếu");
                advance=sources.advance(transaction.getReferenceId());
                var original=advance.getAdvanceRequest();
                wallets.requireReturn(transaction.getId(),advance.getId(),advance.getUser().getId(),original.getProject().getId(),amount);
            }
        }
        return new Prepared(input,request,advance,payslip,transaction,amount,code,recorded);
    }
    private void checkPostOpeningSource(OperationRequest input, java.time.LocalDateTime cutover) {
        var occurred = em.createNativeQuery("WITH " + AccountingSourceTimeline.CTES + """
                 SELECT occurred_at FROM expected_events WHERE event_type=:event AND source_id=:source
                """, java.time.LocalDateTime.class)
                .setParameter("event",input.event().name()).setParameter("source",input.sourceId().toString())
                .getResultList();
        if (occurred.isEmpty() || occurred.getFirst() == null)
            throw new BadRequestException("Thiếu ngày nghiệp vụ từ hồ sơ nguồn để đối chiếu mốc mở sổ");
        var actual = (java.time.LocalDateTime) occurred.getFirst();
        if (actual.isBefore(cutover))
            throw new BadRequestException("Nguồn trước mốc mở sổ cần đối chiếu phần đã chuyển số dư trước khi điều chỉnh");
        if (!input.businessDate().equals(actual.toLocalDate()) ||
                !java.time.YearMonth.from(input.postingDate()).equals(java.time.YearMonth.from(actual)))
            throw new BadRequestException("Ghi bổ sung theo ngày nghiệp vụ gốc và đúng kỳ kế toán của nguồn");
    }

    private Optional<AccountingJournal> requestJournal(AccountingJournalEvent event, Long requestId) {
        return journals.findByEventTypeAndSourceTypeAndSourceId(event, "REQUEST", requestId.toString());
    }

    private void checkPostingPeriod(OperationRequest input) {
        if (input.postingDate().isBefore(input.businessDate()))
            throw new BadRequestException("Ngày ghi sổ không được trước ngày nghiệp vụ");
        String period = java.time.YearMonth.from(input.postingDate()).toString();
        var closed = (Number) em.createNativeQuery("SELECT COUNT(*) FROM accounting_periods WHERE period=:period AND closed")
                .setParameter("period", period).getSingleResult();
        if (closed.longValue() > 0) throw new BadRequestException("Kỳ ghi sổ " + period + " đã khóa");
    }

    private record EventDates(java.time.LocalDate business, java.time.LocalDate posting) {}

    private EventDates expenseDates(AccountingJournalEvent event, Long id, List<Prepared> prepared) {
        var existing = requestJournal(event, id);
        if (existing.isPresent()) {
            var journal = existing.get();
            return new EventDates(journal.getBusinessDate(), journal.getPostingDate());
        }
        return prepared.stream().map(Prepared::input)
                .filter(op -> op.event() == event && op.sourceId().equals(id))
                .findFirst().map(op -> new EventDates(op.businessDate(), op.postingDate())).orElse(null);
    }

    private void checkExpensePairs(List<Prepared> prepared, List<String> errors) {
        for (var item : prepared) {
            var op = item.input();
            if (item.recorded() || (op.event() != AccountingJournalEvent.EXPENSE_VERIFIED
                    && op.event() != AccountingJournalEvent.EXPENSE_PAID)) continue;
            var verified = expenseDates(AccountingJournalEvent.EXPENSE_VERIFIED, op.sourceId(), prepared);
            var paid = expenseDates(AccountingJournalEvent.EXPENSE_PAID, op.sourceId(), prepared);
            if (verified == null) {
                errors.add(item.code() + " · Cần ghi bút toán xác nhận chi phí trước hoặc cùng lô");
            } else if (paid != null && (paid.posting().isBefore(verified.posting()) ||
                    (paid.business() != null && verified.business() != null && paid.business().isBefore(verified.business())))) {
                errors.add(item.code() + " · Ngày thanh toán không được trước ngày xác nhận chi phí");
            }
        }
    }

    private void validateDocuments(Request request,BigDecimal amount,OperationRequest input) {
        if(input.documents()==null||input.documents().isEmpty())throw new BadRequestException("Cần đối chiếu chứng từ và số tiền được sử dụng");
        if(input.documents().stream().map(d->d.allocatedAmount()).reduce(BigDecimal.ZERO,BigDecimal::add).compareTo(amount)!=0)throw new BadRequestException("Tổng phân bổ chứng từ không khớp số tiền nguồn");
        var attached=request.getAttachmentFiles().stream().map(f->f.getId()).toList();
        if(input.documents().stream().anyMatch(d->!attached.contains(d.fileId())||d.allocatedAmount().compareTo(d.totalAmount())>0))throw new BadRequestException("Chứng từ không thuộc yêu cầu hoặc vượt tổng tiền");
    }
}
