package com.mkwang.backend.modules.spreadsheet.dto.response;
import java.util.List;
public record ExcelPreviewResponse(String batchId, String dataset, String state, int totalRows,
        int validRows, int errorRows, List<ExcelRowResponse> rows, List<ExcelRowErrorResponse> errors,
        List<String> results, List<Long> downloadablePdfIds) {

    public ExcelPreviewResponse(String batchId, String dataset, String state, int totalRows,
            int validRows, int errorRows, List<ExcelRowResponse> rows, List<ExcelRowErrorResponse> errors,
            List<String> results) {
        this(batchId, dataset, state, totalRows, validRows, errorRows, rows, errors, results, List.of());
    }
}
