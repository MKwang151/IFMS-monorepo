package com.mkwang.backend.modules.notification.publisher;

/** Publish inside the transaction that persists a pending withdrawal. */
public record WithdrawalPendingRecorded(Long withdrawalId) {}
