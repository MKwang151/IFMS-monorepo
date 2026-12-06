> Đo lại tại e2b629b (DB mới, engine thật). Lượt chạy liền sau Q/A + thẻ bị 429 ở mọi model → HTTP 502 cho 1 ảnh; chạy lại sau khi quota hồi: ĐẠT.

# Nghiệm thu IFMS AI đọc chứng từ — 2026-12-06 19:12

## 0. Trạng thái và chuẩn bị
- [PASS] GET /ai/status bật, không có trường nhà cung cấp — {"enabled": true, "maxCallsPerDay": 1000, "remainingToday": 1000}
- [PASS] Dự án PRJ-ERP-2026 có giai đoạn ACTIVE — dùng lại giai đoạn #2
- Giai đoạn #2, hạng mục: {'Equipment & Software': 2, 'Meals & Entertainment': 3, 'Office Supplies': 5, 'Outsourcing & Services': 4, 'Travel & Accommodation': 1}

## 1. Đọc ảnh và PDF nhiều trang
- [PASS] Ảnh PNG: đọc được tổng tiền, ngày, người bán, MST, số HĐ — HTTP 200; tổng=792000 VAT=72000 ngày=2026-10-02 bán=CÔNG TY CP VĂN PHÒNG PHẨM THIÊN AN MST=0106778899 số=00001458 dòng=3
- [PASS] Ảnh PNG: gợi ý tiêu đề/mô tả + hạng mục trong danh sách của giai đoạn — title='Mua văn phòng phẩm – CÔNG TY CP VĂN PHÒNG PHẨM THIÊN AN' category={'id': 5, 'name': 'Office Supplies'}
- [PASS] Ảnh PNG hợp lệ: không có cảnh báo chất lượng — warnings=[]
- [PASS] PDF 2 trang: tổng 4.400.000, VAT 400.000, MST + số HĐ, ≥2 dòng hàng — HTTP 200; tổng=4400000 VAT=400000 MST=0108123456 số=00001234 dòng=2 cached=False warnings=[]

## 2. Cảnh báo chất lượng / thời hạn
- [PASS] INVOICE_DATE_TOO_OLD khi đọc 'hoa-don-old' — HTTP 200; warnings=['INVOICE_DATE_TOO_OLD']
- [PASS] IMAGE_BLURRY khi đọc 'anh-blur' — HTTP 200; warnings=['IMAGE_BLURRY', 'LINE_ITEMS_MISMATCH']
- [PASS] IMAGE_UNREADABLE khi đọc 'anh-unreadable' — HTTP 200; warnings=['IMAGE_UNREADABLE']
- [PASS] NOT_A_RECEIPT khi đọc 'selfie-not-invoice' — HTTP 200; warnings=['NOT_A_RECEIPT']
- [PASS] INVOICE_DATE_IN_FUTURE khi đọc 'hoa-don-future' — HTTP 200; warnings=['INVOICE_DATE_IN_FUTURE']
- [PASS] CURRENCY_NOT_VND khi đọc 'hoa-don-usd' — HTTP 200; warnings=['CURRENCY_NOT_VND']
- [PASS] AMOUNT_UNREADABLE khi đọc 'hoa-don-no-amount' — HTTP 200; warnings=['AMOUNT_UNREADABLE']
- [PASS] LINE_ITEMS_MISMATCH khi đọc 'hoa-don-items-mismatch' — HTTP 200; warnings=['LINE_ITEMS_MISMATCH']
- [PASS] File không hỗ trợ (.txt) → 4xx, thông báo trung tính — HTTP 400: Chỉ hỗ trợ ảnh JPG, PNG, WEBP hoặc file PDF

## 3. Cảnh báo lưu theo request
- [PASS] Tạo EXPENSE 5.000.000 kèm PDF 4.400.000 — HTTP 201 REQ-IT-1226-025
- [PASS] RECEIPT_AMOUNT_MISMATCH lưu vào request (người tạo thấy) — receiptChecks warnings=['RECEIPT_AMOUNT_MISMATCH']
- [PASS] Đọc lại cùng PDF → cache + RECEIPT_REUSED ngay khi đọc — cached=True warnings=['RECEIPT_REUSED']
- [PASS] RECEIPT_REUSED lưu vào request thứ 2 (trùng MST + số HĐ / cùng file) — HTTP 201; warnings=['RECEIPT_REUSED']
- [PASS] Trưởng nhóm thấy cảnh báo ở màn duyệt — warnings=['RECEIPT_AMOUNT_MISMATCH']
- [PASS] Trưởng nhóm duyệt request 1 — HTTP 200
- [PASS] Kế toán thấy cảnh báo ở màn giải ngân — status=APPROVED_BY_TEAM_LEADER warnings=['RECEIPT_AMOUNT_MISMATCH']

## 4. Quyết toán tạm ứng
- [PASS] Tạo ADVANCE 2.000.000 — HTTP 201 
- [PASS] Kế toán giải ngân tạm ứng (PIN) — HTTP 200 Success
- [PASS] Khoản tạm ứng xuất hiện trong danh sách chưa hoàn ứng — {"id": 4, "requestCode": "REQ-IT-1226-027", "projectName": "Hệ Thống ERP Nội Bộ", "disbursedDate": "2026-12-06", "originalAmount": 2000000.0, "remainingAmount": 2000000.0, "status": "OUTSTANDING", "pr
- [PASS] Đọc hoá đơn nhà hàng cho quyết toán — tổng=1026000 warnings=[]
- [PASS] Tạo REIMBURSE (quyết toán) liên kết bản đọc — HTTP 201 
- [PASS] Chi tiết quyết toán có kết quả đọc chứng từ, không lệch số tiền — receiptChecks=[{"extractionId": 12, "fileId": 3, "fileName": "hoa-don-nha-hang-191247.png", "totalAmount": 1026000.0, "vatAmount": 76000.0, "invoiceDate": "2026-10-04", "vendorName": "NHÀ HÀNG SEN VÀNG", "vendorTaxCode": "0315567890", "invoiceNumber": "0002371", "warnings": []}]
- [PASS] Kế toán mở hồ sơ quyết toán thấy kết quả đọc — status=APPROVED_BY_TEAM_LEADER checks=1

**Kết quả: ĐẠT** — 0 lỗi
