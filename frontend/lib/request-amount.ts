import { formatExactCurrency as formatRequestAmount } from "./format";

export { formatRequestAmount };
export const MIN_REQUEST_AMOUNT = 1_000;

export function requestAmountError(type: string | undefined, amount: number | null | undefined, remaining?: number | null): string | undefined {
  if (amount == null || !Number.isFinite(amount) || amount <= 0) return "Vui lòng nhập số tiền lớn hơn 0.";
  if (type === "REIMBURSE") {
    if (remaining == null) return "Chưa xác định được số dư khoản tạm ứng. Vui lòng kiểm tra lại.";
    if (amount > remaining) return `Số tiền quyết toán vượt số còn lại của khoản tạm ứng (${formatRequestAmount(remaining)}).`;
    if (amount === remaining) return;
    if (remaining < MIN_REQUEST_AMOUNT) return `Vui lòng quyết toán toàn bộ số dư còn lại ${formatRequestAmount(remaining)}.`;
  }
  if (amount < MIN_REQUEST_AMOUNT) return "Số tiền tối thiểu là 1.000 ₫.";
}

export function requestAmountHint(type: string | undefined, remaining?: number | null): string {
  if (type !== "REIMBURSE") return "Số tiền tối thiểu là 1.000 ₫.";
  if (remaining == null) return "Cần xác định số dư khoản tạm ứng để nhập số tiền quyết toán.";
  if (remaining <= 0) return "Khoản tạm ứng đã hết số dư.";
  if (remaining < MIN_REQUEST_AMOUNT) return `Quyết toán toàn bộ số dư còn lại ${formatRequestAmount(remaining)}.`;
  return `Số tiền quyết toán từ 1.000 ₫ đến ${formatRequestAmount(remaining)}.`;
}
