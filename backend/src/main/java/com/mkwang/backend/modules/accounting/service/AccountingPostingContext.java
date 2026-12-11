package com.mkwang.backend.modules.accounting.service;
import java.time.LocalDate;
import java.util.List;
import com.mkwang.backend.modules.accounting.dto.request.BackfillJournalBatchRequest.PayrollAllocationRequest;
/** Scoped to one synchronous, authorized historical posting; never propagates to async work. */
public final class AccountingPostingContext implements AutoCloseable {
    public record Snapshot(LocalDate postingDate,LocalDate businessDate,String evidenceRef, List<PayrollAllocationRequest> payrollAllocations) {}
    private static final ThreadLocal<Snapshot> CURRENT=new ThreadLocal<>();
    private final Snapshot previous;
    private AccountingPostingContext(Snapshot value){previous=CURRENT.get();CURRENT.set(value);}
    public static AccountingPostingContext open(LocalDate posting,LocalDate business,String evidence){return new AccountingPostingContext(new Snapshot(posting,business,evidence,List.of()));}
    public static AccountingPostingContext open(LocalDate posting, LocalDate business, String evidence,
            List<PayrollAllocationRequest> allocations) {
        return new AccountingPostingContext(new Snapshot(posting, business, evidence, allocations == null ? List.of() : List.copyOf(allocations)));
    }
    public static Snapshot current(){return CURRENT.get();}
    @Override public void close(){if(previous==null)CURRENT.remove();else CURRENT.set(previous);}
}
