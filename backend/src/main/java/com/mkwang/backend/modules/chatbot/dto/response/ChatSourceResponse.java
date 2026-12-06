package com.mkwang.backend.modules.chatbot.dto.response;

/** Internal document cited by an answer: file title + section heading. */
public record ChatSourceResponse(int index, String document, String heading) {
}
