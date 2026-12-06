package com.mkwang.backend.modules.chatbot.dto.response;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;
import java.util.Map;

/**
 * Action card proposed by the assistant. The assistant never executes anything: the frontend
 * shows the card and, only when the user confirms, calls the existing business endpoint
 * (which still checks permission, segregation of duties and PIN).
 */
@Getter
@lombok.Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class ChatActionResponse {

    public enum Type { DRAFT_REQUEST, APPROVE, REJECT, DISBURSE, NAVIGATE }

    private Type type;
    private String label;
    /** Short description shown on the card. */
    private String summary;
    private Long requestId;
    private String requestCode;
    private BigDecimal amount;
    /** Frontend route (NAVIGATE / DRAFT_REQUEST, where draft values travel as query params). */
    private String route;
    /** Business endpoint the frontend calls on confirm (APPROVE / REJECT / DISBURSE). */
    private String endpoint;
    private boolean requiresPin;
    private boolean requiresReason;
    /** Draft values for DRAFT_REQUEST (type, amount, description, projectId...). */
    private Map<String, Object> draft;
}
