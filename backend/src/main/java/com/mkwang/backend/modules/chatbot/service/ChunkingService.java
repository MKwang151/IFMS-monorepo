package com.mkwang.backend.modules.chatbot.service;

import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Splits a self-authored Markdown knowledge document into chunks small enough to embed well
 * (roughly 300–500 "tokens", approximated as chars/4), tracking the nearest heading as metadata
 * so answers can point back to a section, and carrying one paragraph of overlap between
 * consecutive chunks so context isn't lost at a chunk boundary.
 */
@Component
public class ChunkingService {

    private static final int TARGET_CHARS = 1400; // ~350 tokens
    private static final Pattern HEADING = Pattern.compile("^#{1,3}\\s+(.*)$", Pattern.MULTILINE);

    public record Chunk(String heading, String content) {
    }

    public List<Chunk> chunk(String markdown) {
        List<Chunk> chunks = new ArrayList<>();
        String[] paragraphs = markdown.strip().split("\n{2,}");

        String currentHeading = null;
        StringBuilder buffer = new StringBuilder();
        String carryOver = null;

        for (String paragraph : paragraphs) {
            String trimmed = paragraph.strip();
            if (trimmed.isEmpty()) {
                continue;
            }
            Matcher headingMatch = HEADING.matcher(trimmed);
            if (headingMatch.find() && trimmed.startsWith("#")) {
                if (buffer.length() > 0) {
                    chunks.add(new Chunk(currentHeading, buffer.toString().strip()));
                    carryOver = lastParagraph(buffer.toString());
                    buffer.setLength(0);
                    if (carryOver != null) {
                        buffer.append(carryOver).append("\n\n");
                    }
                }
                currentHeading = headingMatch.group(1).strip();
                continue;
            }

            if (buffer.length() + trimmed.length() > TARGET_CHARS && buffer.length() > 0) {
                chunks.add(new Chunk(currentHeading, buffer.toString().strip()));
                carryOver = lastParagraph(buffer.toString());
                buffer.setLength(0);
                if (carryOver != null) {
                    buffer.append(carryOver).append("\n\n");
                }
            }
            buffer.append(trimmed).append("\n\n");
        }
        if (buffer.length() > 0 && !buffer.toString().isBlank()) {
            chunks.add(new Chunk(currentHeading, buffer.toString().strip()));
        }
        return chunks;
    }

    private static String lastParagraph(String text) {
        String[] parts = text.strip().split("\n{2,}");
        return parts.length == 0 ? null : parts[parts.length - 1].strip();
    }
}
