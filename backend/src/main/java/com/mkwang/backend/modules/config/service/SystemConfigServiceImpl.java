package com.mkwang.backend.modules.config.service;

import com.mkwang.backend.common.exception.BadRequestException;
import com.mkwang.backend.common.exception.ResourceNotFoundException;
import com.mkwang.backend.modules.config.entity.SystemConfig;
import com.mkwang.backend.modules.config.repository.SystemConfigRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.cache.Cache;
import org.springframework.cache.CacheManager;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.cache.annotation.CachePut;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

/**
 * SystemConfigServiceImpl — caching layer on top of SystemConfigRepository.
 *
 * Cache: "system_configs" (Redis) — TTL cấu hình tại
 * spring.cache.redis.time-to-live
 * Key strategy: config key string, e.g. "WITHDRAW_LIMIT_EMPLOYEE"
 *
 * Flow:
 * get() → @Cacheable → Redis HIT → return; MISS → DB → store in Redis → return
 * set() → DB upsert → @CachePut → update Redis ngay (không cần đợi expire)
 * update() → DB update → @CachePut → update Redis ngay
 * evict() → @CacheEvict → xóa key khỏi Redis; lần sau sẽ load lại từ DB
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class SystemConfigServiceImpl implements SystemConfigService {

    private static final String CACHE_NAME = "system_configs";

    private final SystemConfigRepository systemConfigRepository;
    private final CacheManager cacheManager;

    // ══════════════════════════════════════════════════════════════════
    // LIST ALL (no cache — always fresh for admin)
    // ══════════════════════════════════════════════════════════════════

    @Override
    @PreAuthorize("hasAuthority('SYSTEM_CONFIG_MANAGE')")
    @Transactional(readOnly = true)
    public List<SystemConfig> getAll() {
        return systemConfigRepository.findAll();
    }

    // ══════════════════════════════════════════════════════════════════
    // READ (Redis first, then DB)
    // ══════════════════════════════════════════════════════════════════

    /**
     * @Cacheable: key = configKey.
     *             Returns Optional<String> so null is never cached
     *             (disableCachingNullValues = true).
     */
    @Override
    @Cacheable(cacheNames = CACHE_NAME, key = "#key", unless = "#result.isEmpty()")
    @Transactional(readOnly = true)
    public Optional<String> get(String key) {
        log.debug("[SystemConfig] Cache MISS — loading key='{}' from DB", key);
        return systemConfigRepository.findById(key)
                .map(SystemConfig::getValue);
    }

    @Override
    public String getOrDefault(String key, String defaultValue) {
        return get(key).orElse(defaultValue);
    }

    @Override
    public int getAsInt(String key, int defaultValue) {
        return get(key)
                .map(v -> {
                    try {
                        return Integer.parseInt(v);
                    } catch (NumberFormatException e) {
                        log.warn("[SystemConfig] key='{}' value='{}' is not a valid int, using default={}", key, v,
                                defaultValue);
                        return defaultValue;
                    }
                })
                .orElse(defaultValue);
    }

    @Override
    public long getAsLong(String key, long defaultValue) {
        return get(key)
                .map(v -> {
                    try {
                        return Long.parseLong(v);
                    } catch (NumberFormatException e) {
                        log.warn("[SystemConfig] key='{}' value='{}' is not a valid long, using default={}", key, v,
                                defaultValue);
                        return defaultValue;
                    }
                })
                .orElse(defaultValue);
    }

    @Override
    public boolean getAsBoolean(String key, boolean defaultValue) {
        return get(key)
                .map(v -> {
                    if ("true".equalsIgnoreCase(v) || "false".equalsIgnoreCase(v)) {
                        return Boolean.parseBoolean(v);
                    }
                    log.warn("[SystemConfig] key='{}' value='{}' is not a valid boolean, using default={}", key, v,
                            defaultValue);
                    return defaultValue;
                })
                .orElse(defaultValue);
    }

    @Override
    public BigDecimal getAsBigDecimal(String key, BigDecimal defaultValue) {
        return get(key)
                .map(v -> {
                    try {
                        return new BigDecimal(v);
                    } catch (NumberFormatException e) {
                        log.warn("[SystemConfig] key='{}' value='{}' is not a valid BigDecimal, using default={}", key,
                                v, defaultValue);
                        return defaultValue;
                    }
                })
                .orElse(defaultValue);
    }

    // ══════════════════════════════════════════════════════════════════
    // WRITE (DB + update Redis immediately)
    // ══════════════════════════════════════════════════════════════════

    /**
     * Upsert: tạo mới nếu chưa có, cập nhật nếu đã tồn tại.
     * 
     * @CachePut: luôn ghi vào Redis sau khi lưu DB — bỏ qua cache cũ.
     */
    @Override
    @PreAuthorize("hasAuthority('SYSTEM_CONFIG_MANAGE')")
    @CachePut(cacheNames = CACHE_NAME, key = "#key")
    @Transactional
    public String set(String key, String value, String description) {
        validateValue(key, value);
        SystemConfig config = systemConfigRepository.findById(key)
                .orElse(SystemConfig.builder()
                        .key(key)
                        .description(description)
                        .build());
        config.setValue(value);
        systemConfigRepository.save(config);
        log.info("[SystemConfig] set key='{}' value='{}'", key, value);
        return value; // returned value is stored in cache
    }

    /**
     * Cập nhật giá trị config đã có.
     * Throw ResourceNotFoundException nếu key không tồn tại.
     */
    @Override
    @PreAuthorize("hasAuthority('SYSTEM_CONFIG_MANAGE')")
    @CachePut(cacheNames = CACHE_NAME, key = "#key")
    @Transactional
    public String update(String key, String value) {
        validateValue(key, value);
        SystemConfig config = systemConfigRepository.findById(key)
                .orElseThrow(() -> new ResourceNotFoundException("SystemConfig", "key", key));
        config.setValue(value);
        systemConfigRepository.save(config);
        log.info("[SystemConfig] updated key='{}' value='{}'", key, value);
        return value; // returned value is stored in cache
    }

    // ══════════════════════════════════════════════════════════════════
    // CACHE EVICTION
    // ══════════════════════════════════════════════════════════════════

    @Override
    @PreAuthorize("hasAuthority('SYSTEM_CONFIG_MANAGE')")
    @CacheEvict(cacheNames = CACHE_NAME, key = "#key")
    public void evict(String key) {
        log.info("[SystemConfig] Cache evicted for key='{}'", key);
    }

    @Override
    @PreAuthorize("hasAuthority('SYSTEM_CONFIG_MANAGE')")
    @CacheEvict(cacheNames = CACHE_NAME, allEntries = true)
    public void evictAll() {
        log.info("[SystemConfig] Cache cleared — all system_configs entries evicted");
    }

    @Override
    @PreAuthorize("hasAuthority('SYSTEM_CONFIG_MANAGE')")
    @Transactional(readOnly = true)
    public SystemConfig getForAdmin(String key) {
        return systemConfigRepository.findById(key)
                .orElseThrow(() -> new ResourceNotFoundException("SystemConfig", "key", key));
    }

    @Override
    @PreAuthorize("hasAuthority('SYSTEM_CONFIG_MANAGE')")
    @Transactional(readOnly = true)
    public List<SystemConfig> getAllForAdmin() {
        return systemConfigRepository.findAll();
    }

    @Override
    @PreAuthorize("hasAuthority('SYSTEM_CONFIG_MANAGE')")
    @Transactional
    public List<SystemConfig> batchUpdate(Map<String, String> configs) {
        configs.forEach(this::validateValue); // validate everything first — all-or-nothing
        configs.forEach((key, value) -> {
            SystemConfig config = systemConfigRepository.findById(key)
                    .orElseThrow(() -> new ResourceNotFoundException("SystemConfig", "key", key));
            config.setValue(value);
            systemConfigRepository.save(config);
            log.info("[SystemConfig] batch updated key='{}' value='{}'", key, value);
        });
        Cache cache = cacheManager.getCache(CACHE_NAME);
        if (cache != null) cache.clear();
        return systemConfigRepository.findAll();
    }

    // ══════════════════════════════════════════════════════════════════
    // VALUE VALIDATION — configs are read by money/security code paths, a typo must not reach them
    // ══════════════════════════════════════════════════════════════════

    /** Khoá chỉ đọc và giá trị duy nhất được chấp nhận. */
    private static final Map<String, String> READ_ONLY_VALUES = Map.of("DEFAULT_CURRENCY", "VND");
    private static final Set<String> READ_ONLY_KEYS = READ_ONLY_VALUES.keySet();
    private static final Set<String> BOOLEAN_KEYS = Set.of("PAYROLL_ADVANCE_NETTING", "SYSTEM_MAINTENANCE_MODE");
    /** Miền giá trị khớp với trang Cấu hình hệ thống của FE (admin/settings). */
    private static final Map<String, int[]> INT_RANGES = Map.of(
            "MAX_ATTACHMENT_SIZE_MB", new int[]{1, 100},
            "MAX_ATTACHMENT_COUNT", new int[]{1, 20},
            "JWT_REFRESH_EXPIRY_DAYS", new int[]{1, 365},
            "NOTIFICATION_RETAIN_DAYS", new int[]{1, 365});

    private void validateValue(String key, String value) {
        if (value == null || value.isBlank()) {
            throw new BadRequestException("Giá trị cấu hình '" + key + "' không được để trống");
        }
        String v = value.trim();
        if (READ_ONLY_KEYS.contains(key)) {
            // Toàn bộ sổ cái, cổng VNPay, MockBank và cột tiền chỉ dùng VND; đổi giá trị này không có tác dụng
            // mà chỉ gây hiểu nhầm, nên khoá ở đây.
            if (!v.equals(READ_ONLY_VALUES.get(key))) {
                throw new BadRequestException("'" + key + "' là cấu hình chỉ đọc: hệ thống chỉ hỗ trợ "
                        + READ_ONLY_VALUES.get(key));
            }
        } else if (BOOLEAN_KEYS.contains(key)) {
            if (!v.equals("true") && !v.equals("false")) {
                throw new BadRequestException("'" + key + "' chỉ nhận true hoặc false");
            }
        } else if ("PIN_MAX_RETRY".equals(key)) {
            requireIntInRange(key, v, 1, 20);
        } else if ("PIN_LOCK_MINUTES".equals(key)) {
            requireIntInRange(key, v, 1, 1440);
        } else if (INT_RANGES.containsKey(key)) {
            requireIntInRange(key, v, INT_RANGES.get(key)[0], INT_RANGES.get(key)[1]);
        } else if (key.startsWith("WITHDRAW_LIMIT_") || key.startsWith("FUND_HEALTH_THRESHOLD_")) {
            try {
                if (new BigDecimal(v).signum() < 0) {
                    throw new BadRequestException("'" + key + "' phải là số tiền không âm");
                }
            } catch (NumberFormatException e) {
                throw new BadRequestException("'" + key + "' phải là số tiền hợp lệ");
            }
        }
    }

    private void requireIntInRange(String key, String v, int min, int max) {
        int n;
        try {
            n = Integer.parseInt(v);
        } catch (NumberFormatException e) {
            throw new BadRequestException("'" + key + "' phải là số nguyên");
        }
        if (n < min || n > max) {
            throw new BadRequestException("'" + key + "' phải nằm trong khoảng " + min + ".." + max);
        }
    }
}
