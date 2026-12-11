package com.mkwang.backend.config;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.mkwang.backend.modules.config.controller.AdminSettingsController;
import com.mkwang.backend.modules.config.controller.MaintenanceStatusController;
import com.mkwang.backend.modules.config.service.SystemConfigService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.junit.jupiter.web.SpringJUnitWebConfig;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.context.WebApplicationContext;
import org.springframework.web.servlet.config.annotation.EnableWebMvc;

import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringJUnitWebConfig(MaintenanceRoutingTest.Mvc.class)
class MaintenanceRoutingTest {
    @Configuration
    @EnableWebMvc
    @Import({WebMvcConfig.class, MaintenanceInterceptor.class, MaintenanceStatusController.class,
            AdminSettingsController.class, NormalPage.class})
    static class Mvc {
        @Bean SystemConfigService settings() { return mock(SystemConfigService.class); }
        @Bean ObjectMapper objectMapper() { return new ObjectMapper(); }
    }

    @RestController
    static class NormalPage {
        @GetMapping("/example") public String page() { return "OK"; }
    }

    @Test
    void actualContextPathServesRecoveryRoutesWhileMaintenanceBlocksOrdinaryEndpoints(
            @Autowired WebApplicationContext context, @Autowired SystemConfigService settings) throws Exception {
        var mvc = MockMvcBuilders.webAppContextSetup(context).build();
        when(settings.getAsBoolean(SystemConfigService.MAINTENANCE_MODE, false)).thenReturn(true);
        mvc.perform(get("/api/v1/example").contextPath("/api/v1")).andExpect(status().isServiceUnavailable())
                .andExpect(header().string("X-IFMS-Maintenance", "true"));
        mvc.perform(get("/api/v1/maintenance/status").contextPath("/api/v1")).andExpect(status().isOk())
                .andExpect(jsonPath("$.data").value(true));
        mvc.perform(get("/api/v1/admin/settings").contextPath("/api/v1")).andExpect(status().isOk());
        when(settings.getAsBoolean(SystemConfigService.MAINTENANCE_MODE, false)).thenReturn(false);
        mvc.perform(get("/api/v1/maintenance/status").contextPath("/api/v1")).andExpect(status().isOk())
                .andExpect(jsonPath("$.data").value(false));
        mvc.perform(get("/api/v1/example").contextPath("/api/v1")).andExpect(status().isOk());
    }
}
