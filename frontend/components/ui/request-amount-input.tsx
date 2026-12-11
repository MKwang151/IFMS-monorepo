"use client";

import { CurrencyInput } from "./currency-input";
import { formatRequestAmount, requestAmountHint } from "@/lib/request-amount";

type Props = {
  type?: string;
  amount: number | null | undefined;
  remaining?: number | null;
  error?: string;
  onChange: (amount: number | null) => void;
  onBlur?: () => void;
  id?: string;
};

export function RequestAmountInput({ type, amount, remaining, error, onChange, onBlur, id }: Props) {
  const allowDecimals = (remaining != null && !Number.isInteger(remaining)) || (amount != null && !Number.isInteger(amount));
  const hint = requestAmountHint(type, remaining);
  return <>
    <CurrencyInput id={id} aria-label="Số tiền" value={amount} onChange={onChange} onBlur={onBlur}
      allowDecimals={allowDecimals} preserveValueOnFocus placeholder="Nhập số tiền" error={error} />
    {hint !== error && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    {type === "REIMBURSE" && remaining != null && remaining > 0 && amount !== remaining && (
      <button type="button" className="mt-1 text-sm font-medium text-teal-700 hover:underline" onClick={() => onChange(remaining)}>
        Dùng toàn bộ số dư {formatRequestAmount(remaining)}
      </button>
    )}
  </>;
}
