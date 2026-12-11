package com.mkwang.backend.modules.accounting.service;

final class AccountingSourceTimeline {
    private AccountingSourceTimeline() {}

    static final String CTES = """
                opening AS (
                  SELECT MIN(created_at) AT TIME ZONE 'Asia/Ho_Chi_Minh' AS cutover
                  FROM accounting_journals WHERE event_type='OPENING_BALANCE'
                ), verification AS (
                  SELECT request_id, MIN(created_at) AS occurred_at
                  FROM request_histories WHERE action='VERIFY' GROUP BY request_id
                ), expected_events AS (
                  SELECT CASE r.type WHEN 'ADVANCE' THEN 'ADVANCE_DISBURSED'
                            WHEN 'EXPENSE' THEN 'EXPENSE_PAID' WHEN 'REIMBURSE' THEN 'REIMBURSE_SETTLED'
                            WHEN 'DEPARTMENT_TOPUP' THEN 'DEPARTMENT_ALLOCATION' WHEN 'PROJECT_TOPUP' THEN 'PROJECT_ALLOCATION'
                         END AS event_type, 'REQUEST' AS source_type, r.id::text AS source_id, r.request_code AS code,
                         r.approved_amount AS amount, r.paid_at AS occurred_at
                  FROM requests r
                  WHERE r.status IN ('PAID','REVERSED')
                    AND r.type IN ('ADVANCE','EXPENSE','REIMBURSE','DEPARTMENT_TOPUP','PROJECT_TOPUP')
                  UNION ALL
                  SELECT 'EXPENSE_VERIFIED','REQUEST',r.id::text,r.request_code,r.approved_amount,v.occurred_at
                  FROM requests r JOIN verification v ON v.request_id=r.id
                  WHERE r.type='EXPENSE' AND r.status IN ('PAID','ACCOUNTANT_VERIFIED','REVERSED')
                  UNION ALL
                  SELECT 'PAYROLL_SETTLEMENT','PAYSLIP',p.id::text,p.payslip_code,
                         p.base_salary+p.bonus+p.allowance,p.payment_date
                  FROM payslips p WHERE p.status IN ('PAID','REVERSED')
                  UNION ALL
                  SELECT CASE t.type WHEN 'ADVANCE_RETURN' THEN 'ADVANCE_RETURNED' ELSE 'SYSTEM_TOPUP' END,
                         'TRANSACTION',t.id::text,t.transaction_code,t.amount,t.created_at
                  FROM transactions t WHERE t.type IN ('ADVANCE_RETURN','SYSTEM_TOPUP') AND t.status='SUCCESS'
                )
            """;
}
