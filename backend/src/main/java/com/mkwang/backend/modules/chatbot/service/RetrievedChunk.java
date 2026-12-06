package com.mkwang.backend.modules.chatbot.service;

/** A knowledge chunk judged relevant to a question, with its source for citation. */
public record RetrievedChunk(String sourceDoc, String documentTitle, String heading, String content, double score) {
}
