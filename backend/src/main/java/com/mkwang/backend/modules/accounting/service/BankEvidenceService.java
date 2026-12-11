package com.mkwang.backend.modules.accounting.service;
import com.mkwang.backend.common.exception.*;
import com.mkwang.backend.common.dto.PageResponse;
import com.mkwang.backend.modules.accounting.dto.request.BankStatementQueryRequest;
import com.mkwang.backend.modules.accounting.dto.response.BankStatementLineResponse;
import com.mkwang.backend.modules.accounting.repository.CompanyFundRepository;
import com.mkwang.backend.modules.wallet.service.WalletFinancialEvidenceService;
import com.mkwang.backend.modules.spreadsheet.service.ExcelValues;
import jakarta.persistence.*;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.security.access.prepost.PreAuthorize;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.*;
@Service @RequiredArgsConstructor
public class BankEvidenceService {
    private final BankCandidateQueryService candidateQueries;
    private final CompanyFundRepository funds;private final WalletFinancialEvidenceService movements;
    @PersistenceContext private EntityManager em;

    public record TopupEvidence(Long id, String bankReference, BigDecimal amount) {}

    @Transactional(readOnly=true)
    @PreAuthorize("hasAnyRole('CFO','ACCOUNTANT')")
    public com.mkwang.backend.common.dto.PageResponse<com.mkwang.backend.modules.accounting.dto.response.BankCandidateResponse> topupCandidates(String search,LocalDate from,LocalDate to,BigDecimal amount,int page,int limit) {
        return candidateQueries.find(true,account(),search,from,to,amount,page,limit);
    }

    @Transactional
    public TopupEvidence requireBookedTopupEvidence(Long lineId,BigDecimal amount) {
        @SuppressWarnings("unchecked") List<Object[]> rows=em.createNativeQuery("""
                SELECT s.bank_account,s.bank_reference,s.amount,s.direction,
                       CASE WHEN c.statement_line_id IS NOT NULL THEN 'BOOKED' ELSE s.state END,m.id
                FROM bank_statement_lines s
                LEFT JOIN bank_booking_confirmations c ON c.statement_line_id=s.id
                LEFT JOIN bank_statement_matches m ON m.statement_line_id=s.id
                WHERE s.id=:id FOR UPDATE OF s
                """).setParameter("id",lineId).getResultList();
        if(rows.isEmpty()) throw new BadRequestException("Cần chọn dòng sao kê đã xác nhận");
        Object[] row=rows.get(0);
        if(!account().equals(row[0])||!"IN".equals(row[3])||!"BOOKED".equals(row[4])||row[5]!=null
                ||((BigDecimal)row[2]).compareTo(amount)!=0) {
            throw new BadRequestException("Chứng từ nạp phải là dòng IN/BOOKED chưa dùng, đúng tài khoản và đúng số tiền");
        }
        return new TopupEvidence(lineId,(String)row[1],(BigDecimal)row[2]);
    }
    @Transactional(readOnly=true)
    public boolean hasBookedMatch(Long transactionId) {
        return ((Number)em.createNativeQuery("""
                SELECT COUNT(*) FROM bank_statement_matches m JOIN bank_statement_lines s ON s.id=m.statement_line_id
                LEFT JOIN bank_booking_confirmations c ON c.statement_line_id=s.id
                WHERE m.transaction_id=:id AND (s.state='BOOKED' OR c.statement_line_id IS NOT NULL)
                """).setParameter("id",transactionId).getSingleResult()).longValue()==1;
    }
    @Transactional(readOnly=true)
    @PreAuthorize("hasAnyRole('CFO','ACCOUNTANT')")
    public com.mkwang.backend.common.dto.PageResponse<com.mkwang.backend.modules.accounting.dto.response.BankCandidateResponse> candidates(Long lineId,String search,LocalDate from,LocalDate to,int page,int limit) {
        var rows=em.createNativeQuery("SELECT bank_account,amount,direction FROM bank_statement_lines WHERE id=:id").setParameter("id",lineId).getResultList();
        if(rows.isEmpty()) throw new ResourceNotFoundException("Không có dòng sao kê");
        Object[] row=(Object[])rows.getFirst();
        if(!account().equals(row[0])) throw new BadRequestException("Dòng sao kê không thuộc tài khoản đang đối soát");
        return candidateQueries.find(false,null,search,from,to,"IN".equals(row[2])?(BigDecimal)row[1]:((BigDecimal)row[1]).negate(),page,limit);
    }
    @Transactional
    @PreAuthorize("hasAnyRole('CFO','ACCOUNTANT')")
    public void confirmMatch(Long lineId,Long transactionId,String reason) {
        var accounts=em.createNativeQuery("SELECT bank_account FROM bank_statement_lines WHERE id=:id").setParameter("id",lineId).getResultList();
        if(accounts.isEmpty())throw new ResourceNotFoundException("Không có dòng sao kê");
        if(!account().equals(accounts.getFirst()))throw new BadRequestException("Dòng sao kê không thuộc tài khoản đang đối soát");
        var principal=(com.mkwang.backend.modules.auth.security.UserDetailsAdapter)org.springframework.security.core.context.SecurityContextHolder.getContext().getAuthentication().getPrincipal();
        match(lineId,transactionId,principal.getUser().getId(),reason);
    }
    @Transactional
    @PreAuthorize("hasAnyRole('CFO','ACCOUNTANT')")
    public void configure(com.mkwang.backend.modules.accounting.dto.request.ConfigureBankAccountRequest input) {
        if(!"CORPORATE_OPERATING_POOL".equals(input.purpose())) throw new BadRequestException("Chỉ đối soát tài khoản tiền vận hành thuộc công ty trong IFMS");
        var fund=funds.findDefault().orElseThrow(()->new BadRequestException("Chưa có quỹ công ty"));
        em.createNativeQuery("SELECT id FROM company_funds WHERE id=:id FOR UPDATE").setParameter("id",fund.getId()).getSingleResult();
        if(fund.getBankAccount()!=null&&!fund.getBankAccount().equals(input.account())
                &&((Number)em.createNativeQuery("SELECT COUNT(*) FROM bank_statement_lines").getSingleResult()).longValue()>0) {
            throw new BadRequestException("Tài khoản đã có sao kê; cần chuyển đổi có đối chiếu thay vì ghi đè");
        }
        fund.setBankAccount(input.account().trim());fund.setBankName(input.bankName().trim());
        fund.setBankScopeConfirmed(true);fund.setBankScopeEvidence(input.evidenceRef().trim());
    }
    @Transactional(readOnly=true)
    public BigDecimal pendingSigned(java.time.Instant asOf) {
        @SuppressWarnings("unchecked") List<Number> ids=em.createNativeQuery("""
                SELECT m.transaction_id FROM bank_statement_matches m JOIN bank_statement_lines s ON s.id=m.statement_line_id
                WHERE s.bank_account=:account AND s.state='PENDING' AND s.booking_date<=:date
                  AND NOT EXISTS(SELECT 1 FROM bank_booking_confirmations c WHERE c.statement_line_id=s.id AND c.booking_date<=:date)
                """).setParameter("account",account()).setParameter("date",asOf.atZone(java.time.ZoneId.of("Asia/Ho_Chi_Minh")).toLocalDate()).getResultList();
        BigDecimal total=BigDecimal.ZERO;
        for(var id:ids) {
            var movement=movements.get(id.longValue());
            if(!movement.createdAt().isAfter(java.time.LocalDateTime.ofInstant(asOf,java.time.ZoneId.of("Asia/Ho_Chi_Minh")))) total=total.add(movement.signedAmount());
        }
        return total;
    }
    @Transactional
    public void validateTopupReversal(Long line,BigDecimal amount) {
        if(line==null) throw new BadRequestException("Cần dòng sao kê xác nhận tiền đã trả ra ngân hàng");
        @SuppressWarnings("unchecked") List<Object[]> rows=em.createNativeQuery("""
                SELECT s.bank_account,s.direction,s.amount,CASE WHEN c.statement_line_id IS NOT NULL THEN 'BOOKED' ELSE s.state END,m.id FROM bank_statement_lines s
                LEFT JOIN bank_statement_matches m ON m.statement_line_id=s.id
                LEFT JOIN bank_booking_confirmations c ON c.statement_line_id=s.id WHERE s.id=:id FOR UPDATE OF s
                """).setParameter("id",line).getResultList();
        if(rows.isEmpty()) throw new BadRequestException("Không có chứng từ ngân hàng");
        var row=rows.get(0);
        if(!account().equals(row[0])||!"OUT".equals(row[1])||((BigDecimal)row[2]).compareTo(amount)!=0||!"BOOKED".equals(row[3])||row[4]!=null) {
            throw new BadRequestException("Cần sao kê OUT/BOOKED đúng tài khoản, đúng số tiền và chưa được sử dụng");
        }
    }
    public String account() {
        var fund=funds.findDefault().orElseThrow(()->new BadRequestException("Chưa khởi tạo quỹ công ty"));
        if(fund.getBankAccount()==null||fund.getBankAccount().isBlank()) throw new BadRequestException("Cần cấu hình tài khoản ngân hàng công ty trước");
        return fund.getBankAccount();
    }
    @Transactional(readOnly=true, noRollbackFor=BaseException.class)
    public Long validateImport(String account, String reference, LocalDate date, BigDecimal amount, String direction,
            String state, Long transactionId) {
        @SuppressWarnings("unchecked") List<Object[]> rows=em.createNativeQuery("""
                SELECT s.amount,s.direction,s.state,c.statement_line_id,s.id,s.booking_date FROM bank_statement_lines s
                LEFT JOIN bank_booking_confirmations c ON c.statement_line_id=s.id
                WHERE s.bank_account=:account AND lower(s.bank_reference)=lower(:ref)
                """).setParameter("account",account).setParameter("ref",reference).getResultList();
        if (rows.isEmpty()) {
            if (transactionId != null) validateMatch(transactionId, amount, direction);
            return null;
        }
        if (rows.size() > 1) throw new BadRequestException("Nhiều dòng sao kê cùng mã; cần đối chiếu trước khi xác nhận");
        var row=rows.get(0);
        if(!"PENDING".equals(row[2])||row[3]!=null||!"BOOKED".equals(state)
                ||((BigDecimal)row[0]).compareTo(amount)!=0||!direction.equals(row[1])) {
            throw new BadRequestException("Sao kê đã nhập; chỉ cho phép xác nhận BOOKED cho dòng PENDING cùng số tiền/chiều tiền");
        }
        if (transactionId != null)
            throw new BadRequestException("Khi xác nhận BOOKED, để trống transactionId; liên kết đối soát gốc được giữ nguyên");
        if (date.isBefore(LocalDate.parse(row[5].toString())))
            throw new BadRequestException("Ngày xác nhận BOOKED phải từ ngày sao kê PENDING trở đi");
        return ((Number) row[4]).longValue();
    }
    @Transactional(readOnly=true)
    public void validateMatch(Long transactionId,BigDecimal amount,String direction) {
        var movement=movements.get(transactionId);
        if(movement.signedAmount().signum()==0||movement.signedAmount().abs().compareTo(amount)!=0
                ||("IN".equals(direction)!=(movement.signedAmount().signum()>0))) throw new BadRequestException("Giao dịch không khớp tiền/chiều tiền hoặc chỉ là phân bổ nội bộ");
        if(((Number)em.createNativeQuery("SELECT COUNT(*) FROM bank_statement_matches WHERE transaction_id=:id").setParameter("id",transactionId).getSingleResult()).longValue()>0) throw new BadRequestException("Giao dịch đã khớp dòng sao kê khác");
    }
    @Transactional
    public Long importLine(String account,String reference,LocalDate date,String direction,BigDecimal amount,String state,String description,Long actor,Long transaction) {
        em.createNativeQuery("SELECT pg_advisory_xact_lock(hashtextextended(:key,0))")
                .setParameter("key","IFMS_BANK:"+account+":"+reference.toLowerCase(Locale.ROOT)).getSingleResult();
        Long existing = validateImport(account, reference, date, amount, direction, state, transaction);
        if (existing != null) {
            em.createNativeQuery("INSERT INTO bank_booking_confirmations(statement_line_id,booking_date,actor_id,evidence_ref) VALUES (:line,:date,:actor,:ref)")
                    .setParameter("line",existing.longValue()).setParameter("date",date).setParameter("actor",actor)
                    .setParameter("ref",description==null||description.isBlank()?reference:description).executeUpdate();
            return existing;
        }
        Number id=(Number)em.createNativeQuery("""
                INSERT INTO bank_statement_lines(bank_account,bank_reference,booking_date,direction,amount,state,description,imported_by)
                VALUES (:account,:ref,:date,:direction,:amount,:state,:description,:actor) RETURNING id
                """).setParameter("account",account).setParameter("ref",reference).setParameter("date",date)
                .setParameter("direction",direction).setParameter("amount",amount).setParameter("state",state)
                .setParameter("description",description).setParameter("actor",actor).getSingleResult();
        if(transaction!=null) match(id.longValue(),transaction,actor,"Xác nhận đối chiếu khi nhập sao kê");
        return id.longValue();
    }
    @Transactional
    public void match(Long line,Long transaction,Long actor,String reason) {
        var rows=em.createNativeQuery("SELECT amount,direction FROM bank_statement_lines WHERE id=:id FOR UPDATE").setParameter("id",line).getResultList();
        if(rows.isEmpty()) throw new ResourceNotFoundException("Không có dòng sao kê");
        boolean alreadyMatched = (Boolean) em.createNativeQuery("""
                SELECT EXISTS(SELECT 1 FROM bank_statement_matches WHERE statement_line_id=:id)
                """).setParameter("id", line).getSingleResult();
        if (alreadyMatched) throw new BadRequestException("Dòng sao kê đã được đối chiếu với giao dịch");
        Object[] source=(Object[])rows.getFirst();
        validateMatch(transaction,(BigDecimal)source[0],(String)source[1]);
        em.createNativeQuery("INSERT INTO bank_statement_matches(statement_line_id,transaction_id,matched_by,reason) VALUES (:line,:transaction,:actor,:reason)")
                .setParameter("line",line).setParameter("transaction",transaction).setParameter("actor",actor).setParameter("reason",reason).executeUpdate();
    }
    private static final String FILTERED_LINES = """
            FROM bank_statement_lines s
            LEFT JOIN bank_booking_confirmations c ON c.statement_line_id=s.id
            LEFT JOIN bank_statement_matches m ON m.statement_line_id=s.id
                AND m.matched_at < (CAST(CAST(:asOf AS date)+1 AS timestamp) AT TIME ZONE 'Asia/Ho_Chi_Minh')
            LEFT JOIN transactions t ON t.id=m.transaction_id
            CROSS JOIN LATERAL (
                SELECT CASE WHEN c.booking_date<=:asOf THEN c.booking_date ELSE s.booking_date END AS effective_date,
                       CASE WHEN c.booking_date<=:asOf THEN 'BOOKED' ELSE s.state END AS effective_state
            ) v
            CROSS JOIN LATERAL (
                SELECT CASE WHEN :original THEN s.booking_date ELSE v.effective_date END AS filter_date
            ) f
            WHERE s.bank_account=:account AND s.booking_date<=:asOf
              AND f.filter_date BETWEEN :from AND :to
              AND (NOT :pending OR v.effective_state='PENDING')
            """;
    private static final String SELECT_LINES = """
            SELECT s.id,s.bank_account,s.bank_reference,v.effective_date,s.direction,s.amount,
                   v.effective_state,s.description,m.transaction_id,s.booking_date,c.booking_date,
                   f.filter_date,s.state,c.evidence_ref,t.transaction_code,m.reason
            """ + FILTERED_LINES + " ORDER BY f.filter_date,s.id";

    private Query lineQuery(String sql, String account, BankStatementQueryRequest filters) {
        LocalDate asOf = filters.asOf() == null ? LocalDate.of(9999,12,31) : filters.asOf();
        LocalDate to = filters.to() == null
                ? (filters.asOf() == null ? LocalDate.now(java.time.ZoneId.of("Asia/Ho_Chi_Minh")) : asOf)
                : filters.to();
        return em.createNativeQuery(sql).setParameter("account", account).setParameter("asOf",asOf)
                .setParameter("from", filters.from() == null ? LocalDate.of(1900,1,1) : filters.from())
                .setParameter("to",to).setParameter("original",filters.dateBasis() == BankStatementQueryRequest.DateBasis.ORIGINAL)
                .setParameter("pending",filters.pendingOnly());
    }

    @SuppressWarnings("unchecked")
    private List<BankStatementLineResponse> readLines(String account, BankStatementQueryRequest filters, int offset, int limit) {
        List<Object[]> rows = lineQuery(SELECT_LINES, account, filters).setFirstResult(offset).setMaxResults(limit).getResultList();
        return rows.stream().map(this::statement).toList();
    }

    private BankStatementLineResponse statement(Object[] row) {
        String state = (String)row[6];
        Long transactionId = row[8] == null ? null : ((Number)row[8]).longValue();
        String matching = transactionId == null ? "UNMATCHED" : "PENDING".equals(state) ? "IN_TRANSIT" : "MATCHED";
        return new BankStatementLineResponse(((Number)row[0]).longValue(), (String)row[1], (String)row[2],
                dateValue(row[3]), (String)row[4], (BigDecimal)row[5], state, (String)row[7], transactionId, matching,
                dateValue(row[9]),dateValue(row[10]),dateValue(row[11]),(String)row[12],(String)row[13],
                (String)row[14],(String)row[15]);
    }

    private LocalDate dateValue(Object value) {
        return value == null ? null : LocalDate.parse(value.toString());
    }

    @Transactional(readOnly=true)
    @PreAuthorize("hasAnyRole('CFO','ACCOUNTANT')")
    public List<Map<String,Object>> lines(LocalDate from,LocalDate to,int max) {
        return lines(new BankStatementQueryRequest(from,to,null,null,false),max);
    }

    @Transactional(readOnly=true)
    @PreAuthorize("hasAnyRole('CFO','ACCOUNTANT')")
    public List<Map<String,Object>> lines(BankStatementQueryRequest filters,int max) {
        var data = readLines(account(), filters, 0, max+1);
        if (data.size()>max) throw new BadRequestException("Sao kê vượt giới hạn " + max + " dòng; hãy thu hẹp khoảng ngày");
        return data.stream().map(row -> ExcelValues.values("id",row.id(),"bankAccount",row.bankAccount(),
                "bankReference",row.bankReference(),"bookingDate",row.filterDate().toString(),"direction",row.direction(),
                "amount",row.amount(),"state",row.state(),"description",row.description(),"transactionId",row.transactionId(),
                "matchingStatus",row.matchingStatus(),"originalBookingDate",row.originalBookingDate(),
                "confirmationBookingDate",row.confirmationBookingDate(),"confirmationEvidence",row.confirmationEvidence(),
                "dateBasis",filters.dateBasis(),"asOf",filters.asOf())).toList();
    }

    @Transactional(readOnly = true, isolation = org.springframework.transaction.annotation.Isolation.REPEATABLE_READ)
    @PreAuthorize("hasAnyRole('CFO','ACCOUNTANT')")
    public PageResponse<BankStatementLineResponse> linePage(LocalDate from,LocalDate to,int page,int size) {
        return linePage(new BankStatementQueryRequest(from,to,null,null,false),page,size);
    }

    @Transactional(readOnly = true, isolation = org.springframework.transaction.annotation.Isolation.REPEATABLE_READ)
    @PreAuthorize("hasAnyRole('CFO','ACCOUNTANT')")
    public PageResponse<BankStatementLineResponse> linePage(BankStatementQueryRequest filters,int page,int size) {
        if (page<1 || size<1 || size>200 || (long)(page-1)*size>Integer.MAX_VALUE)
            throw new BadRequestException("Phân trang sao kê không hợp lệ");
        String account = account();
        long total = countLines(filters,account);
        var items = readLines(account, filters, (page-1)*size, size);
        return PageResponse.<BankStatementLineResponse>builder()
                .items(items).page(page).size(size).total(total).totalPages((int)((total+size-1)/size)).build();
    }

    @Transactional(readOnly=true)
    @PreAuthorize("hasAnyRole('CFO','ACCOUNTANT')")
    public long pendingAt(LocalDate cutoff) {
        String account = funds.findById(1L).map(fund -> fund.getBankAccount()).orElse(null);
        return account == null || account.isBlank() ? 0
                : countLines(new BankStatementQueryRequest(null,cutoff,BankStatementQueryRequest.DateBasis.ORIGINAL,cutoff,true),account);
    }

    private long countLines(BankStatementQueryRequest filters,String account) {
        return ((Number)lineQuery("SELECT COUNT(*) " + FILTERED_LINES,account,filters).getSingleResult()).longValue();
    }
}
