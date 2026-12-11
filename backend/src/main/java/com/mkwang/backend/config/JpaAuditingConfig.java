package com.mkwang.backend.config;

import com.mkwang.backend.modules.auth.security.UserDetailsAdapter;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.data.domain.AuditorAware;
import org.springframework.data.jpa.repository.config.EnableJpaAuditing;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.core.user.OAuth2User;

import java.util.Optional;

@Configuration
@EnableJpaAuditing(auditorAwareRef = "auditorProvider")
@RequiredArgsConstructor
public class JpaAuditingConfig {

    private final JdbcTemplate jdbc;

    @Bean
    public AuditorAware<Long> auditorProvider() {
        return new AuditorAware<Long>() {
            @Override
            public Optional<Long> getCurrentAuditor() {
                Authentication authentication = SecurityContextHolder.getContext().getAuthentication();

                // Check if user is not authenticated
                if (authentication == null ||
                        !authentication.isAuthenticated() ||
                        authentication instanceof AnonymousAuthenticationToken) {
                    return Optional.empty();
                }

                Object principal = authentication.getPrincipal();

                // 1. JWT Authentication - Principal is UserDetailsAdapter
                if (principal instanceof UserDetailsAdapter) {
                    UserDetailsAdapter userDetails = (UserDetailsAdapter) principal;
                    return Optional.ofNullable(userDetails.getUser().getId());
                }

                // 2. OAuth2 Authentication - Principal is OAuth2User (Google login)
                if (principal instanceof OAuth2User) {
                    OAuth2User oauth2User = (OAuth2User) principal;
                    String email = oauth2User.getAttribute("email");

                    if (email != null) {
                        return findAuditorId(email);
                    }
                }

                // 3. Fallback - try to get from username (email)
                String username = authentication.getName();
                if (username != null && !"anonymousUser".equals(username)) {
                    return findAuditorId(username);
                }

                return Optional.empty();
            }
        };
    }

    private Optional<Long> findAuditorId(String email) {
        // Audit callbacks run during a flush. A JPA query here can flush again recursively.
        return jdbc.query("select id from users where email = ?", (rs, row) -> rs.getLong("id"), email)
                .stream().findFirst();
    }
}
