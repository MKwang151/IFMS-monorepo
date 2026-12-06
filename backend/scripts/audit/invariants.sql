-- Bất biến sổ cái IFMS. Mỗi truy vấn trả về số dòng VI PHẠM (0 = đạt).
-- Thiết kế (docs/project_1/financial-architecture.md, deposit-withdraw.md):
--  * Chuyển nội bộ: mỗi transaction có tổng DEBIT = tổng CREDIT.
--  * Tiền qua biên hệ thống (DEPOSIT / WITHDRAW / SYSTEM_TOPUP...) chỉ có 1 vế ledger; vế còn lại là
--    ví kiểm soát FLOAT_MAIN (balance-only, không có ledger) => FLOAT_MAIN = SUM(số dư mọi ví khác).
--  * Số dư ví = balance_after của bút toán cuối; chuỗi balance_after liên tục.
\pset footer off
\echo '== I1: transaction nội bộ lệch Nợ/Có (2 vế trở lên) =='
SELECT t.id, t.transaction_code, t.type,
       SUM(CASE WHEN l.direction='DEBIT' THEN l.amount ELSE 0 END) AS debit,
       SUM(CASE WHEN l.direction='CREDIT' THEN l.amount ELSE 0 END) AS credit
FROM transactions t JOIN ledger_entries l ON l.transaction_id=t.id
GROUP BY t.id HAVING COUNT(l.id) > 1
   AND SUM(CASE WHEN l.direction='DEBIT' THEN l.amount ELSE -l.amount END) <> 0;

\echo '== I2: FLOAT_MAIN <> SUM(các ví khác) =='
SELECT f.balance AS float_main, (SELECT SUM(balance) FROM wallets WHERE owner_type <> 'FLOAT_MAIN') AS sum_others
FROM wallets f WHERE f.owner_type='FLOAT_MAIN'
  AND f.balance <> (SELECT SUM(balance) FROM wallets WHERE owner_type <> 'FLOAT_MAIN');

\echo '== I3: ví âm hoặc locked > balance =='
SELECT id, owner_type, owner_id, balance, locked_balance FROM wallets
WHERE balance < 0 OR locked_balance < 0 OR locked_balance > balance;

\echo '== I4: số dư ví <> balance_after của bút toán cuối =='
SELECT w.id, w.owner_type, w.owner_id, w.balance, last.balance_after
FROM wallets w JOIN LATERAL (
  SELECT balance_after FROM ledger_entries le WHERE le.wallet_id=w.id ORDER BY le.id DESC LIMIT 1) last ON true
WHERE w.balance <> last.balance_after;

\echo '== I5: chuỗi balance_after đứt (prev ± amount <> after) =='
SELECT * FROM (
  SELECT le.id, le.wallet_id, le.direction, le.amount, le.balance_after,
         LAG(le.balance_after) OVER (PARTITION BY le.wallet_id ORDER BY le.id) AS prev_after
  FROM ledger_entries le) x
WHERE prev_after IS NOT NULL
  AND balance_after <> prev_after + CASE WHEN direction='CREDIT' THEN amount ELSE -amount END;

\echo '== I6: tiền chỉ vào/ra hệ thống qua giao dịch 1 vế: SUM(CREDIT-DEBIT) 1 vế = FLOAT_MAIN - vốn ban đầu =='
SELECT (SELECT balance FROM wallets WHERE owner_type='FLOAT_MAIN') - 50000000000 AS float_delta,
       COALESCE(SUM(CASE WHEN l.direction='CREDIT' THEN l.amount ELSE -l.amount END),0) AS one_sided_net
FROM ledger_entries l
WHERE l.transaction_id IN (SELECT transaction_id FROM ledger_entries GROUP BY transaction_id HAVING COUNT(*)=1)
HAVING (SELECT balance FROM wallets WHERE owner_type='FLOAT_MAIN') - 50000000000
       <> COALESCE(SUM(CASE WHEN l.direction='CREDIT' THEN l.amount ELSE -l.amount END),0);

\echo '== I7: AdvanceBalance không nhất quán (remaining âm / vượt gốc / SETTLED mà còn dư) =='
SELECT * FROM advance_balances
WHERE remaining_amount < 0 OR remaining_amount > original_amount
   OR (status='SETTLED' AND remaining_amount <> 0);

\echo '== I8: AdvanceBalance gốc <> đã hoàn + trả tiền mặt + trừ lương + legacy + còn lại =='
SELECT id, original_amount, reimbursed_amount, cash_returned_amount, payroll_offset_amount,
       legacy_unclassified_amount, remaining_amount FROM advance_balances
WHERE original_amount <> reimbursed_amount + cash_returned_amount + payroll_offset_amount
                         + legacy_unclassified_amount + remaining_amount;

\echo '== I9: locked_balance ví PROJECT <> tổng reserved_amount của request ADVANCE/EXPENSE đang chờ chi =='
SELECT w.owner_id AS project_id, w.locked_balance, x.reserved
FROM wallets w CROSS JOIN LATERAL (
  SELECT COALESCE(SUM(r.reserved_amount),0) AS reserved FROM requests r
  WHERE r.project_id = w.owner_id AND r.type IN ('ADVANCE','EXPENSE')
    AND r.status IN ('APPROVED_BY_TEAM_LEADER','ACCOUNTANT_VERIFIED')) x
WHERE w.owner_type='PROJECT' AND w.locked_balance <> x.reserved;

\echo '== I10: ADVANCE/EXPENSE đã duyệt TL nhưng reserved_amount < approved_amount (không giải ngân được) =='
SELECT id, request_code, type, status, approved_amount, reserved_amount FROM requests
WHERE type IN ('ADVANCE','EXPENSE') AND status IN ('APPROVED_BY_TEAM_LEADER','ACCOUNTANT_VERIFIED')
  AND reserved_amount < COALESCE(approved_amount, amount);

\echo '== I11: locked_balance ví USER <> tổng yêu cầu rút tiền PENDING =='
SELECT w.owner_id AS user_id, w.locked_balance, x.pending
FROM wallets w CROSS JOIN LATERAL (
  SELECT COALESCE(SUM(amount),0) AS pending FROM withdrawal_requests wr
  WHERE wr.user_id = w.owner_id AND wr.status = 'PENDING') x
WHERE w.owner_type='USER' AND w.locked_balance <> x.pending;

\echo '== I12: ví có số dư <> 0 nhưng không có bút toán nào (tiền sinh ra ngoài ledger) =='
SELECT w.id, w.owner_type, w.owner_id, w.balance FROM wallets w
WHERE w.owner_type <> 'FLOAT_MAIN' AND w.balance <> 0
  AND NOT EXISTS (SELECT 1 FROM ledger_entries l WHERE l.wallet_id = w.id);

\echo '== I13: ADVANCE PAID thiếu AdvanceBalance, hoặc AdvanceBalance của ADVANCE chưa PAID =='
SELECT r.id, r.request_code, r.status FROM requests r
WHERE r.type='ADVANCE' AND (
      (r.status='PAID' AND NOT EXISTS (SELECT 1 FROM advance_balances a WHERE a.advance_request_id=r.id))
   OR (r.status NOT IN ('PAID','REVERSED') AND EXISTS (SELECT 1 FROM advance_balances a WHERE a.advance_request_id=r.id)));

\echo '== I14: deposit COMPLETED phải có đúng 1 giao dịch DEPOSIT; deposit khác thì 0 =='
SELECT d.id, d.deposit_code, d.status, x.cnt
FROM deposit_logs d CROSS JOIN LATERAL (
  SELECT COUNT(*) AS cnt FROM transactions t WHERE t.type='DEPOSIT' AND t.reference_id=d.id) x
WHERE (d.status='COMPLETED' AND x.cnt <> 1) OR (d.status<>'COMPLETED' AND x.cnt <> 0);

\echo '== I15: withdraw COMPLETED phải có đúng 1 giao dịch WITHDRAW; trạng thái khác thì 0 =='
SELECT wr.id, wr.withdraw_code, wr.status, x.cnt
FROM withdrawal_requests wr CROSS JOIN LATERAL (
  SELECT COUNT(*) AS cnt FROM transactions t WHERE t.type='WITHDRAW' AND t.reference_id=wr.id) x
WHERE (wr.status='COMPLETED' AND x.cnt <> 1) OR (wr.status<>'COMPLETED' AND x.cnt <> 0);
