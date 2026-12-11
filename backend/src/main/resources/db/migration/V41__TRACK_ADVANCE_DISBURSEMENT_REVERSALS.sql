ALTER TABLE advance_balances ADD COLUMN IF NOT EXISTS disbursement_reversed_amount DECIMAL(19, 2) NOT NULL DEFAULT 0;
