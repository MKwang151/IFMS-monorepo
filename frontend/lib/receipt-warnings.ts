// Nhãn tiếng Việt cho mã cảnh báo chứng từ do IFMS AI phát hiện (khớp ReceiptExtractionServiceImpl)

export const RECEIPT_WARNING_LABELS: Record<string, string> = {
  AMOUNT_UNREADABLE: "Không đọc được số tiền",
  LINE_ITEMS_MISMATCH: "Tổng các dòng hàng không khớp tổng tiền",
  INVOICE_DATE_IN_FUTURE: "Ngày hoá đơn ở tương lai",
  INVOICE_DATE_TOO_OLD: "Hoá đơn đã quá cũ",
  CURRENCY_NOT_VND: "Hoá đơn không dùng VND",
  RECEIPT_AMOUNT_MISMATCH: "Số tiền đề nghị lệch so với hoá đơn",
  RECEIPT_REUSED: "Hoá đơn/chứng từ đã dùng cho yêu cầu khác (nghi trùng)",
  NOT_A_RECEIPT: "File có vẻ không phải hoá đơn/chứng từ",
  IMAGE_BLURRY: "Ảnh mờ, khó đọc",
  IMAGE_UNREADABLE: "Không đọc được nội dung ảnh",
};

/** Cảnh báo nghiêm trọng (tô đỏ); còn lại tô vàng */
export const SEVERE_RECEIPT_WARNINGS = new Set(["RECEIPT_REUSED", "NOT_A_RECEIPT", "RECEIPT_AMOUNT_MISMATCH", "IMAGE_UNREADABLE"]);

export function receiptWarningLabel(code: string): string {
  return RECEIPT_WARNING_LABELS[code] ?? code;
}
