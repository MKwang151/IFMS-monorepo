package com.mkwang.backend.modules.chatbot.service.tool;

import com.mkwang.backend.modules.notification.dto.response.NotificationResponse;
import com.mkwang.backend.modules.notification.service.NotificationService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.*;

@Component
@RequiredArgsConstructor
public class UnreadNotificationsTool implements ChatTool {

    private final NotificationService notificationService;

    @Override public String name() { return "get_unread_notifications"; }
    @Override public String description() { return "Số thông báo chưa đọc và 5 thông báo chưa đọc mới nhất của người đang hỏi."; }
    @Override public Map<String, Object> parameters() { return Map.of(); }
    @Override public Set<String> requiredAnyAuthority() { return Set.of("NOTIFICATION_VIEW"); }
    @Override public String dataLabel() { return "thông báo của bạn"; }

    @Override
    public ToolResult execute(Map<String, Object> args, ToolContext ctx) {
        long unread = notificationService.getUnreadCount(ctx.userId());
        List<Map<String, Object>> items = new ArrayList<>();
        for (NotificationResponse n : notificationService.getNotifications(ctx.userId(), false, null, 1, 5).getItems()) {
            items.add(new LinkedHashMap<>(Map.of("title", ToolFormat.str(n.getTitle()), "message", ToolFormat.str(n.getMessage()),
                    "createdAt", String.valueOf(n.getCreatedAt()))));
        }
        StringBuilder text = new StringBuilder("Bạn có **").append(unread).append("** thông báo chưa đọc");
        text.append(items.isEmpty() ? "." : ":");
        items.forEach(m -> text.append("\n- ").append(m.get("title")));
        return ToolResult.of(Map.of("unreadCount", unread, "latestUnread", items), text.toString());
    }
}
