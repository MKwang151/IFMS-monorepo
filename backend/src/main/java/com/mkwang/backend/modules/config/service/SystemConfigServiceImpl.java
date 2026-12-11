package com.mkwang.backend.modules.config.service;

import com.mkwang.backend.common.exception.ResourceNotFoundException;
import com.mkwang.backend.common.exception.BadRequestException;
import com.mkwang.backend.modules.config.entity.SystemConfig;
import com.mkwang.backend.modules.config.repository.SystemConfigRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.cache.Cache;
import org.springframework.cache.CacheManager;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.cache.annotation.CachePut;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.List;
import java.util.Map;
import java.util.Optional;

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

    @Value("${application.security.pin.max-retry:5}")
    private int pinMaxRetry;
    @Value("${application.security.pin.lock-minutes:30}")
    private int pinLockMinutes;
    @Value("${application.security.jwt.refresh-token.expiration}")
    private long refreshExpirationMillis;

    @Override
    public Optional<String> deploymentValue(String key) {
        return Optional.ofNullable(switch (key) {
            case "PIN_MAX_RETRY" -> Integer.toString(pinMaxRetry);
            case "PIN_LOCK_MINUTES" -> Integer.toString(pinLockMinutes);
            case "JWT_REFRESH_EXPIRY_DAYS" -> BigDecimal.valueOf(refreshExpirationMillis)
                    .divide(BigDecimal.valueOf(86_400_000), 8, RoundingMode.HALF_UP).stripTrailingZeros().toPlainString();
            case "DEFAULT_CURRENCY" -> "VND";
            default -> null;
        });
    }

    private String validateValue(String key, String value) {
        if (deploymentValue(key).isPresent()) {
            throw new BadRequestException("Cấu hình chỉ đọc: " + key);
        }
        int maximum = switch (key) {
            case MAX_ATTACHMENT_COUNT -> 20;
            case MAX_ATTACHMENT_SIZE_MB -> 100;
            case NOTIFICATION_RETAIN_DAYS -> 365;
            default -> 0;
        };
        if (maximum == 0) return value;
        try {
            int parsed = Integer.parseInt(value.trim());
            if (parsed >= 1 && parsed <= maximum) return Integer.toString(parsed);
        } catch (NumberFormatException ignored) {
            // Use the same range message for a malformed value.
        }
        throw new BadRequestException(key + " phải là số nguyên từ 1 đến " + maximum + ".");
    }

    // ══════════════════════════════════════════════════════════════════
    // LIST ALL (no cache — always fresh for admin)
    // ══════════════════════════════════════════════════════════════════

    @Override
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
    @CachePut(cacheNames = CACHE_NAME, key = "#key")
    @Transactional
    public String set(String key, String value, String description) {
        value = validateValue(key, value);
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
    @CachePut(cacheNames = CACHE_NAME, key = "#key")
    @Transactional
    public String update(String key, String value) {
        value = validateValue(key, value);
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
    @CacheEvict(cacheNames = CACHE_NAME, key = "#key")
    public void evict(String key) {
        log.info("[SystemConfig] Cache evicted for key='{}'", key);
    }

    @Override
    @CacheEvict(cacheNames = CACHE_NAME, allEntries = true)
    public void evictAll() {
        log.info("[SystemConfig] Cache cleared — all system_configs entries evicted");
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
        Map<String, String> validated = new java.util.LinkedHashMap<>();
        configs.forEach((key, value) -> validated.put(key, validateValue(key, value)));
        validated.forEach((key, value) -> {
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
}
