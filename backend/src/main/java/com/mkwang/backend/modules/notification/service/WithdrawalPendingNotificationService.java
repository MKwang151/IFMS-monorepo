package com.mkwang.backend.modules.notification.service;

import com.mkwang.backend.common.dto.SseEvent;
import com.mkwang.backend.common.exception.ResourceNotFoundException;
import com.mkwang.backend.common.sse.SseEventType;
import com.mkwang.backend.common.sse.SseService;
import com.mkwang.backend.common.utils.AfterCommit;
import com.mkwang.backend.modules.notification.entity.Notification;
import com.mkwang.backend.modules.notification.entity.NotificationType;
import com.mkwang.backend.modules.notification.mapper.NotificationMapper;
import com.mkwang.backend.modules.notification.publisher.WithdrawalPendingRecorded;
import com.mkwang.backend.modules.notification.repository.NotificationRepository;
import com.mkwang.backend.modules.user.entity.Permission;
import com.mkwang.backend.modules.user.service.UserService;
import com.mkwang.backend.modules.wallet.entity.WithdrawStatus;
import com.mkwang.backend.modules.wallet.repository.WithdrawRequestRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.event.TransactionalEventListener;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Service
@RequiredArgsConstructor
public class WithdrawalPendingNotificationService {
    private final WithdrawRequestRepository withdrawals;
    private final NotificationRepository notifications;
    private final NotificationMapper mapper;
    private final UserService users;
    private final SseService sse;
    private final JdbcTemplate jdbc;

    @TransactionalEventListener
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void onRecorded(WithdrawalPendingRecorded event) {
        var withdrawal = withdrawals.findById(event.withdrawalId()).orElse(null);
        if (withdrawal == null || withdrawal.getStatus() != WithdrawStatus.PENDING) {
            return;
        }
        for (var accountant : users.getActiveUsersByRoleName("ACCOUNTANT")) {
            if (!accountant.getRole().hasPermission(Permission.TRANSACTION_APPROVE_WITHDRAW)) {
                continue;
            }
            int claimed = jdbc.update("""
                    INSERT INTO withdrawal_notification_receipts (withdrawal_id, recipient_id)
                    VALUES (?, ?) ON CONFLICT DO NOTHING
                    """, withdrawal.getId(), accountant.getId());
            if (claimed == 0) {
                continue;
            }
            var notice = notifications.save(Notification.builder()
                    .user(accountant)
                    .type(NotificationType.WITHDRAWAL_PENDING)
                    .title("Có phiếu rút tiền chờ xử lý")
                    .message("Phiếu " + withdrawal.getWithdrawCode() + " đang chờ kế toán xử lý.")
                    .refId(withdrawal.getId())
                    .refType("WITHDRAWAL")
                    .build());
            var payload = mapper.toDto(notice);
            AfterCommit.run(() -> sse.sendToUser(accountant.getId(),
                    SseEvent.builder().event(SseEventType.NOTIFICATION).data(payload).build()));
        }
    }

    @PreAuthorize("hasRole('ACCOUNTANT') and hasAuthority('TRANSACTION_APPROVE_WITHDRAW')")
    @Transactional(readOnly = true)
    public Detail detail(Long id) {
        var withdrawal = withdrawals.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy phiếu rút tiền."));
        return new Detail(withdrawal.getId(), withdrawal.getWithdrawCode(), withdrawal.getAmount(),
                withdrawal.getStatus(), withdrawal.getCreatedAt());
    }

    public record Detail(Long id, String code, BigDecimal amount, WithdrawStatus status, LocalDateTime createdAt) {}
}
