"use client";

import React, { useState } from "react";

interface CurrencyInputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "onChange" | "value" | "type"> {
  value: number | null | undefined;
  onChange: (value: number | null) => void;
  error?: string;
  allowDecimals?: boolean;
  preserveValueOnFocus?: boolean;
  locale?: string;
  currencyLabel?: string;
}

function digitsOnly(value: string): string {
  return value.replace(/\D/g, "").replace(/^0+(?=\d)/, "");
}

function formatValue(value: number | null | undefined, locale: string, allowDecimals: boolean, useGrouping: boolean): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "";
  const amount = allowDecimals ? value : Math.trunc(value);
  return amount.toLocaleString(locale, { useGrouping, maximumFractionDigits: allowDecimals ? 2 : 0 });
}

export function CurrencyInput({
  value,
  onChange,
  error,
  allowDecimals = false,
  preserveValueOnFocus = false,
  locale = "vi-VN",
  currencyLabel = "VND",
  className = "",
  disabled,
  onBlur,
  onFocus,
  ...props
}: CurrencyInputProps) {
  const [isFocused, setIsFocused] = useState(false);
  const [draft, setDraft] = useState("");
  const displayValue = isFocused ? draft : formatValue(value, locale, allowDecimals, true);

  const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    if (allowDecimals) {
      const parts = new Intl.NumberFormat(locale).formatToParts(1234.5);
      const decimal = parts.find(part => part.type === "decimal")?.value ?? ".";
      const group = parts.find(part => part.type === "group")?.value;
      let raw = event.target.value;
      if (decimal !== "." && /^\d*\.\d{0,2}$/.test(raw)) {
        raw = raw.replace(".", decimal);
      } else if (group) {
        raw = raw.split(group).join("");
      }
      const normalized = raw.replace(decimal, ".");
      if (!/^\d*(\.\d{0,2})?$/.test(normalized)) return;
      setDraft(raw);
      onChange(normalized && normalized !== "." ? Number(normalized) : null);
      return;
    }
    const digits = digitsOnly(event.target.value);
    setDraft(digits);
    onChange(digits ? Number(digits) : null);
  };

  const handleFocus = (event: React.FocusEvent<HTMLInputElement>) => {
    // Preserve the browser selection when focus and selection arrive together.
    setDraft(preserveValueOnFocus ? event.currentTarget.value : formatValue(value, locale, allowDecimals, false));
    setIsFocused(true);
    onFocus?.(event);
  };

  const handleBlur = (event: React.FocusEvent<HTMLInputElement>) => {
    setIsFocused(false);
    onBlur?.(event);
  };

  return (
    <div className="space-y-1">
      <div className="relative">
        <input
          {...props}
          type="text"
          inputMode={allowDecimals ? "decimal" : "numeric"}
          disabled={disabled}
          value={displayValue}
          onChange={handleChange}
          onFocus={handleFocus}
          onBlur={handleBlur}
          className={`w-full rounded-xl border bg-white px-4 py-3 pr-16 text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/40 disabled:cursor-not-allowed disabled:opacity-60 ${
            error ? "border-rose-300" : "border-slate-200"
          } ${className}`}
        />
        <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-xs font-medium text-slate-400">
          {currencyLabel}
        </span>
      </div>
      {error && <p className="text-xs text-rose-600">{error}</p>}
    </div>
  );
}
