package com.mkwang.backend.modules.notification.service;

import com.mkwang.backend.modules.notification.entity.*;
import com.mkwang.backend.modules.notification.entity.Notification;
import com.mkwang.backend.modules.notification.repository.NotificationRepository;
import java.util.*;
import org.springframework.data.domain.*;

/**
 * Ghi/đọc dữ liệu domain notification cho bộ seed khởi tạo (config/DataInitializer, DataSeeder) —
 * seed gọi qua service của từng domain thay vì inject repository chéo domain. Không dùng cho nghiệp vụ.
 */
public interface NotificationSeedService {

    Notification save(Notification entity);
}
