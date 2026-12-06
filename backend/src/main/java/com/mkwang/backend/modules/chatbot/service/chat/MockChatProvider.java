package com.mkwang.backend.modules.chatbot.service.chat;

import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Locale;

/**
 * Offline stand-in for {@code app.chatbot.provider=mock} — used for demos without network/API
 * key, or as a manual fallback if the real provider is flaky on demo day. Picks a canned natural
 * answer (Vietnamese or English, matched to the question) by keyword match; otherwise falls back
 * to the retrieved context's first paragraph, or a generic "don't know" reply.
 */
@Component
public class MockChatProvider implements ChatProvider {

    @Override
    public String provider() {
        return "mock";
    }

    @Override
    public boolean isConfigured() {
        return true;
    }

    @Override
    public String reply(String context, List<ChatTurn> history, String question) {
        String q = question == null ? "" : question.toLowerCase(Locale.ROOT);
        boolean english = looksEnglish(q);

        if (containsAny(q, "chào", "hello", "hi ")) {
            return english
                    ? "Hi! I'm the IFMS virtual assistant — what can I help you with today?"
                    : "Chào bạn! Mình là trợ lý ảo của IFMS, bạn cần hỗ trợ gì về hệ thống không?";
        }
        if (containsAny(q, "model", "ai nào", "công nghệ", "ai gì", "do ai", "what model", "which ai",
                "what are you", "powered by")) {
            return english
                    ? "I'm just the IFMS system's own virtual assistant — I'd rather not get into the "
                      + "technical details behind me. What can I help you with?"
                    : "Mình là trợ lý ảo riêng của hệ thống IFMS thôi, chi tiết kỹ thuật phía sau thì "
                      + "mình không tiện chia sẻ nhé. Bạn đang cần mình giúp gì?";
        }
        if (context != null && !context.isBlank()) {
            String firstParagraph = context.strip().split("\n\n", 2)[0];
            return english
                    ? "Based on the system documentation: " + firstParagraph.strip()
                      + "\n\nWould you like me to explain any part of this further?"
                    : "Theo tài liệu hệ thống thì: " + firstParagraph.strip()
                      + "\n\nBạn cần mình giải thích rõ hơn phần nào không?";
        }
        return english
                ? "I don't have information about that in the system documentation yet. Try "
                  + "rephrasing your question, or reach out to accounting/admin for help."
                : "Hiện mình chưa có thông tin về việc này trong tài liệu hệ thống. Bạn thử hỏi theo "
                  + "cách khác, hoặc liên hệ bộ phận kế toán/quản trị để được hỗ trợ thêm nhé.";
    }

    /** Crude heuristic: Vietnamese text almost always has at least one diacritic mark. */
    private static boolean looksEnglish(String text) {
        return !text.isBlank() && text.codePoints().noneMatch(cp -> {
            char c = (char) cp;
            return "àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ"
                    .indexOf(Character.toLowerCase(c)) >= 0;
        });
    }

    private static boolean containsAny(String text, String... keywords) {
        for (String k : keywords) {
            if (text.contains(k)) {
                return true;
            }
        }
        return false;
    }
}
