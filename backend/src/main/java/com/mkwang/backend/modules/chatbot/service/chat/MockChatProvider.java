package com.mkwang.backend.modules.chatbot.service.chat;

import com.mkwang.backend.modules.chatbot.service.RetrievedChunk;
import com.mkwang.backend.modules.chatbot.service.intent.IntentRouter;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.stream.Collectors;

/**
 * Offline engine for {@code app.chatbot.provider=mock} (development, E2E, demo without network).
 * Supports the whole flow like the real engine: picks tools with the rule-based {@link IntentRouter},
 * answers from tool results, answers documentation questions from the best retrieved chunk with a
 * [1] citation, and says it does not know when nothing relevant was retrieved.
 */
@Component
@RequiredArgsConstructor
public class MockChatProvider implements ChatProvider {

    private final IntentRouter intentRouter;

    @Override
    public String provider() {
        return "mock";
    }

    @Override
    public boolean isConfigured() {
        return true;
    }

    @Override
    public ModelReply generate(ModelRequest request) {
        List<ModelMessage> messages = request.messages();
        ModelMessage last = messages.get(messages.size() - 1);
        if (last.kind() == ModelMessage.Kind.TOOL_RESULTS) {
            return ModelReply.text(last.results().stream().map(ModelMessage.ToolOutput::fallbackText)
                    .collect(Collectors.joining("\n\n")));
        }
        String question = last.text();
        boolean english = GeminiChatProvider.looksEnglish(question);

        IntentRouter.Intent intent = intentRouter.route(question, null);
        if (intent.kind() == IntentRouter.Kind.NONE) {
            intent = intentRouter.followUp(question, previousIntent(messages));
        }
        if (intent.kind() == IntentRouter.Kind.TOOL) {
            String tool = intent.tool();
            if (request.tools().stream().anyMatch(t -> t.name().equals(tool))) {
                return new ModelReply(null, List.of(new ToolCall(tool, intent.args())), null);
            }
        }
        if (intent.kind() == IntentRouter.Kind.GREETING) {
            return ModelReply.text(english
                    ? "Hi! I'm the IFMS Assistant. I can explain how the system works or look up your own data — what do you need?"
                    : "Chào bạn! Mình là Trợ lý IFMS. Mình có thể giải thích quy trình hoặc tra cứu dữ liệu của chính bạn — bạn cần gì?");
        }
        List<RetrievedChunk> docs = request.documents();
        if (docs != null && !docs.isEmpty()) {
            RetrievedChunk top = docs.get(0);
            String body = firstParagraphs(top.content());
            return ModelReply.text((english ? "According to the IFMS documentation: " : "Theo tài liệu IFMS: ")
                    + body + " [1]");
        }
        return ModelReply.text(english
                ? "I don't know — the IFMS documentation doesn't cover this. Please contact Accounting or the system administrator."
                : "Mình không biết — tài liệu IFMS chưa có thông tin về việc này. Bạn có thể liên hệ bộ phận Kế toán hoặc quản trị hệ thống.");
    }

    private IntentRouter.Intent previousIntent(List<ModelMessage> messages) {
        for (int i = messages.size() - 2; i >= 0; i--) {
            ModelMessage m = messages.get(i);
            if (m.kind() == ModelMessage.Kind.USER) {
                IntentRouter.Intent prev = intentRouter.route(m.text(), null);
                if (prev.kind() == IntentRouter.Kind.TOOL) return prev;
            }
        }
        return null;
    }

    private static String firstParagraphs(String content) {
        String[] paragraphs = content.strip().split("\\n\\s*\\n");
        StringBuilder sb = new StringBuilder();
        for (String p : paragraphs) {
            if (sb.length() > 0 && sb.length() + p.length() > 700) break;
            if (sb.length() > 0) sb.append("\n\n");
            sb.append(p.strip());
        }
        return sb.toString();
    }
}
