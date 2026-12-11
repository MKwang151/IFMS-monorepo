package com.mkwang.backend.config;

import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

@Configuration
@RequiredArgsConstructor
public class WebMvcConfig implements WebMvcConfigurer {

    private final MaintenanceInterceptor maintenanceInterceptor;

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(maintenanceInterceptor)
                // Spring MVC matches paths relative to server.servlet.context-path.
                .addPathPatterns("/**")
                .excludePathPatterns(
                    "/auth/**", "/maintenance/status", "/health", "/actuator/**",
                    "/admin/settings", "/system-configs/**",
                    "/payments/*/ipn", "/payments/*/return",
                    "/error", "/swagger-ui/**", "/swagger-ui.html", "/v3/api-docs/**"
                );
    }
}
