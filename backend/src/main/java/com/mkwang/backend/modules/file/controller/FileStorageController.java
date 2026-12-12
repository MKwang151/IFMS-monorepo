package com.mkwang.backend.modules.file.controller;

import com.mkwang.backend.common.dto.ApiResponse;
import com.mkwang.backend.modules.auth.security.UserDetailsAdapter;
import com.mkwang.backend.modules.file.dto.response.UploadSignatureResponse;
import com.mkwang.backend.modules.file.entity.UploadFolder;
import com.mkwang.backend.modules.file.service.CloudinaryService;
import com.mkwang.backend.modules.file.service.RegisteredPdfDownloadService;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.nio.charset.StandardCharsets;

@RestController
@RequestMapping("/uploads")
@RequiredArgsConstructor
public class FileStorageController {

    private final CloudinaryService cloudinaryService;
    private final RegisteredPdfDownloadService pdfDownloads;
    private final com.mkwang.backend.modules.file.service.FileStorageService fileStorageService;

    @org.springframework.web.bind.annotation.PostMapping("/documents")
    public ResponseEntity<ApiResponse<com.mkwang.backend.modules.file.dto.response.RegisteredDocumentResponse>> register(
            @jakarta.validation.Valid @org.springframework.web.bind.annotation.RequestBody com.mkwang.backend.modules.file.dto.request.RegisterDocumentRequest request) {
        return ResponseEntity.ok(ApiResponse.success(fileStorageService.register(request)));
    }

    @GetMapping("/documents/{fileId}/content")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<byte[]> downloadPdf(@PathVariable Long fileId,
            @AuthenticationPrincipal UserDetailsAdapter viewer) {
        var pdf = pdfDownloads.download(fileId, viewer);
        return ResponseEntity.ok()
                .contentType(MediaType.APPLICATION_PDF)
                .cacheControl(CacheControl.noStore())
                .header("X-Content-Type-Options", "nosniff")
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment()
                        .filename(pdf.fileName(), StandardCharsets.UTF_8).build().toString())
                .body(pdf.content());
    }

    @GetMapping("/signature")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<ApiResponse<UploadSignatureResponse>> getSignature(
            @RequestParam UploadFolder folder
    ) {
        return ResponseEntity
                .status(HttpStatus.OK)
                .body(ApiResponse.success(cloudinaryService.generateSignature(folder)));
    }

}
