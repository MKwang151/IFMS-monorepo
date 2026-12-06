package com.mkwang.backend.config;

import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

@Configuration
@RequiredArgsConstructor
public class WebMvcConfig implements WebMvcConfigurer {

    private final MaintenanceInterceptor maintenanceInterceptor;

    /**
     * Interceptor patterns are matched against the path INSIDE the servlet context
     * (server.servlet.context-path = /api/v1), so they must not repeat the /api/v1 prefix —
     * "/api/v1/**" never matched anything and maintenance mode was never enforced.
     */
    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(maintenanceInterceptor)
                .addPathPatterns("/**")
                .excludePathPatterns(
                    "/auth/**",
                    "/health",
                    "/actuator/**",
                    // Gateway server-to-server callbacks: money already moved at the gateway, must still be recorded
                    "/payments/*/ipn",
                    "/payments/*/return",
                    "/v3/api-docs/**",
                    "/swagger-ui/**",
                    "/swagger-ui.html",
                    "/error"
                );
    }
}
