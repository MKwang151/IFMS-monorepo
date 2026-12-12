package com.mkwang.backend.modules.file.service;

import com.mkwang.backend.config.CloudinaryConfig;
import com.mkwang.backend.modules.file.entity.FileStorage;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.net.URI;
import java.util.Arrays;
import java.util.Set;
import java.util.stream.Collectors;

/** Opt-in for a bounded set of already registered PDF records. */
@Component
public class RegisteredPdfPolicy {

    static final int MAX_BYTES = 10 * 1024 * 1024;

    private final Set<Long> enabledIds;
    private final CloudinaryConfig cloudinary;

    public RegisteredPdfPolicy(
            @Value("${application.file-storage.authenticated-pdf-ids}") String ids,
            CloudinaryConfig cloudinary) {
        this.cloudinary = cloudinary;
        this.enabledIds = Arrays.stream(ids.split(","))
                .map(String::trim)
                .filter(value -> !value.isEmpty())
                .map(Long::valueOf)
                .collect(Collectors.toUnmodifiableSet());
    }

    public boolean allows(FileStorage file) {
        if (file.getId() == null || !enabledIds.contains(file.getId()) || file.getCreatedBy() == null
                || !"application/pdf".equals(file.getFileType())
                || file.getSize() == null || file.getSize() <= 0 || file.getSize() > MAX_BYTES
                || file.getUrl() == null || cloudinary.getCloudName() == null) {
            return false;
        }

        var prefix = "requests/" + file.getCreatedBy() + "/";
        var publicId = file.getCloudinaryPublicId();
        if (publicId == null || !publicId.startsWith(prefix)
                || !publicId.substring(prefix.length()).matches("[a-zA-Z0-9_-]+")) {
            return false;
        }

        try {
            var url = URI.create(file.getUrl());
            return "https".equals(url.getScheme()) && "res.cloudinary.com".equals(url.getRawAuthority())
                    && url.getRawQuery() == null && url.getRawFragment() == null
                    && url.getRawPath().matches("/" + java.util.regex.Pattern.quote(cloudinary.getCloudName())
                    + "/image/upload/v[0-9]+/" + java.util.regex.Pattern.quote(publicId) + "\\.pdf");
        } catch (IllegalArgumentException ex) {
            return false;
        }
    }
}
