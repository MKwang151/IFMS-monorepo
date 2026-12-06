package com.mkwang.backend.modules.notification.service;

import com.mkwang.backend.modules.notification.entity.*;
import com.mkwang.backend.modules.notification.entity.Notification;
import com.mkwang.backend.modules.notification.repository.NotificationRepository;
import java.util.*;
import org.springframework.data.domain.*;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class NotificationSeedServiceImpl implements NotificationSeedService {

    private final NotificationRepository notificationRepository;

    @Override
    public Notification save(Notification entity) {
        return notificationRepository.save(entity);
    }
}
