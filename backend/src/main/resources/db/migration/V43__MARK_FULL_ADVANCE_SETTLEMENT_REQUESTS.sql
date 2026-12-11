ALTER TABLE requests
    ADD COLUMN full_advance_settlement_required BOOLEAN NOT NULL DEFAULT FALSE;
