package com.mkwang.backend.modules.file.service;

import com.cloudinary.Cloudinary;
import com.mkwang.backend.common.exception.BaseException;
import com.mkwang.backend.common.exception.ResourceNotFoundException;
import com.mkwang.backend.modules.auth.security.UserDetailsAdapter;
import com.mkwang.backend.modules.file.entity.FileStorage;
import com.mkwang.backend.modules.file.repository.FileStorageRepository;
import com.mkwang.backend.modules.request.repository.RequestRepository;
import com.mkwang.backend.modules.request.service.RequestService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;

import java.net.URI;
import java.net.HttpURLConnection;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Arrays;
import java.util.Map;

@Service
@RequiredArgsConstructor
public class RegisteredPdfDownloadService {

    public record Download(String fileName, byte[] content) {}

    private static final byte[] PDF_HEADER = "%PDF-".getBytes(StandardCharsets.US_ASCII);
    private final FileStorageRepository files;
    private final RegisteredPdfPolicy policy;
    private final RequestService requests;
    private final RequestRepository requestRepository;
    private final Cloudinary cloudinary;

    @PreAuthorize("isAuthenticated()")
    public Download download(Long fileId, UserDetailsAdapter viewer) {
        FileStorage file = files.findById(fileId).filter(policy::allows)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy chứng từ."));
        requireAccess(file, viewer);
        return new Download(file.getFileName(), retrieve(file));
    }

    private void requireAccess(FileStorage file, UserDetailsAdapter viewer) {
        Long userId = viewer.getUser().getId();
        var attachedRequest = files.findAttachedRequestId(file.getId());
        if (attachedRequest.isEmpty()) {
            if (userId.equals(file.getCreatedBy()) && has(viewer, "REQUEST_VIEW_SELF")) {
                return;
            }
        } else {
            Long requestId = attachedRequest.get();
            if (has(viewer, "REQUEST_VIEW_SELF")
                    && requestRepository.findByIdAndRequesterId(requestId, userId).isPresent()) {
                return;
            }
            if (has(viewer, "REQUEST_APPROVE_TEAM_LEADER")) {
                requests.getTlApprovalDetail(requestId, userId);
                return;
            } else if (has(viewer, "REQUEST_VIEW_APPROVED")) {
                requests.getAccountantDisbursementDetail(requestId);
                return;
            }
        }
        throw new ResourceNotFoundException("Không tìm thấy chứng từ.");
    }

    private boolean has(UserDetailsAdapter viewer, String authority) {
        return viewer.getAuthorities().stream().anyMatch(grant -> authority.equals(grant.getAuthority()));
    }

    private byte[] retrieve(FileStorage file) {
        HttpURLConnection connection = null;
        try {
            var url = URI.create(cloudinary.privateDownload(file.getCloudinaryPublicId(), "pdf", Map.of(
                    "resource_type", "image", "type", "upload", "secure", true,
                    "expires_at", Instant.now().plusSeconds(60).getEpochSecond(), "attachment", true)));
            if (!"https".equals(url.getScheme()) || !"api.cloudinary.com".equals(url.getRawAuthority())) {
                throw storageError();
            }
            connection = (HttpURLConnection) url.toURL().openConnection();
            connection.setConnectTimeout(5_000);
            connection.setReadTimeout(15_000);
            connection.setInstanceFollowRedirects(false);
            if (connection.getResponseCode() != HttpURLConnection.HTTP_OK) {
                throw storageError();
            }
            try (var body = connection.getInputStream()) {
                var bytes = body.readNBytes(Math.toIntExact(file.getSize()) + 1);
                if (bytes.length != file.getSize() || bytes.length < PDF_HEADER.length
                        || !Arrays.equals(PDF_HEADER, 0, PDF_HEADER.length, bytes, 0, PDF_HEADER.length)) {
                    throw storageError();
                }
                return bytes;
            }
        } catch (Exception ex) {
            // Client and SDK exception messages can contain the signed URL.
            throw storageError();
        } finally {
            if (connection != null) {
                connection.disconnect();
            }
        }
    }

    private BaseException storageError() {
        return new BaseException("Không thể tải PDF từ kho chứng từ.", HttpStatus.BAD_GATEWAY);
    }
}
