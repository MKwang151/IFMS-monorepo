import com.mkwang.backend.BackendApplication;
import com.mkwang.backend.modules.accounting.service.AccountingPostingContext;
import jakarta.servlet.Filter;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.time.LocalDate;
import java.sql.SQLException;
import javax.sql.DataSource;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.ApplicationContextInitializer;
import org.springframework.context.support.GenericApplicationContext;
import org.springframework.core.Ordered;

/** Local demo-only bootstrap. The normal IFMS server never reads this header. */
public class EnterpriseDemoApplication {
    public static void main(String[] args) {
        if (!"true".equals(System.getenv("IFMS_ENTERPRISE_LOCAL_DEMO"))
                || !"127.0.0.1".equals(System.getenv("SERVER_ADDRESS"))) {
            throw new IllegalStateException("A dedicated loopback demo instance is required");
        }
        String identityToken = System.getenv("IFMS_ENTERPRISE_IDENTITY_TOKEN");
        if (identityToken == null || identityToken.length() < 32) {
            throw new IllegalStateException("The runner must supply a demo identity token");
        }
        var app = new SpringApplication(BackendApplication.class);
        app.addInitializers((ApplicationContextInitializer<GenericApplicationContext>) context ->
            context.registerBean("enterpriseDemoPostingDate", FilterRegistrationBean.class, () -> {
                Filter filter = (request, response, chain) -> {
                    var http = (HttpServletRequest) request;
                    if ((http.getContextPath() + "/__enterprise_demo_identity").equals(http.getRequestURI())) {
                        var reply = (HttpServletResponse) response;
                        if (!identityToken.equals(http.getHeader("X-IFMS-Demo-Identity"))) {
                            reply.sendError(404);
                            return;
                        }
                        try (var connection = context.getBean(DataSource.class).getConnection();
                                var stmt = connection.createStatement();
                                var result = stmt.executeQuery("SELECT current_database()")) {
                            if (!result.next()) {
                                throw new ServletException("Unable to identify the demo database");
                            }
                            reply.setContentType("text/plain");
                            reply.getWriter().write(result.getString(1));
                        } catch (SQLException e) {
                            throw new ServletException("Unable to identify the demo database", e);
                        }
                        return;
                    }
                    var dateHeader = http.getHeader("X-IFMS-Demo-Posting-Date");
                    if (dateHeader == null) {
                        chain.doFilter(request, response);
                        return;
                    }
                    LocalDate date;
                    try {
                        date = LocalDate.parse(dateHeader);
                        if (date.isBefore(LocalDate.of(2026, 10, 1)) || date.isAfter(LocalDate.of(2026, 12, 12))) {
                            throw new IllegalArgumentException();
                        }
                    } catch (RuntimeException e) {
                        ((HttpServletResponse) response).sendError(400, "Invalid enterprise demo date");
                        return;
                    }
                    try (var posting = AccountingPostingContext.open(date, date, "IFMS-ENTERPRISE-2026")) {
                        chain.doFilter(request, response);
                    }
                };
                var registration = new FilterRegistrationBean<>(filter);
                registration.setOrder(Ordered.HIGHEST_PRECEDENCE + 25);
                registration.addUrlPatterns("/*");
                return registration;
            }));
        app.run(args);
    }
}
