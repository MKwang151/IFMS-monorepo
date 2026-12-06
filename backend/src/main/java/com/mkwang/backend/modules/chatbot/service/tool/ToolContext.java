package com.mkwang.backend.modules.chatbot.service.tool;

import com.mkwang.backend.modules.user.entity.User;

import java.util.Set;

/** Who is asking — always built from the SecurityContext, never from model output. */
public record ToolContext(User user, Set<String> authorities) {

    public Long userId() {
        return user.getId();
    }

    public boolean has(String authority) {
        return authorities.contains(authority);
    }
}
