package com.mkwang.backend.modules.file.repository;

import com.mkwang.backend.modules.file.entity.FileStorage;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface FileStorageRepository extends JpaRepository<FileStorage, Long> {
    Optional<FileStorage> findByCloudinaryPublicId(String cloudinaryPublicId);
    List<FileStorage> findAllByCloudinaryPublicIdIn(List<String> publicIds);

    @Query("select attachment.request.id from RequestAttachment attachment where attachment.file.id = :fileId")
    Optional<Long> findAttachedRequestId(@Param("fileId") Long fileId);
}
