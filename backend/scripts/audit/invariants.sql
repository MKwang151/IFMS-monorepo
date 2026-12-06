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
