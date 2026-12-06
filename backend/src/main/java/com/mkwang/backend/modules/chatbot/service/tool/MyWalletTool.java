package com.mkwang.backend.modules.chatbot.service.tool;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.mkwang.backend.modules.wallet.dto.response.WalletResponse;
import com.mkwang.backend.modules.wallet.service.WalletService;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Component;

import java.util.*;

@Component
@RequiredArgsConstructor
public class MyWalletTool implements ChatTool {

    private final WalletService walletService;
    private final ObjectMapper objectMapper;

    @Override public String name() { return "get_my_wallet"; }
    @Override public String description() { return "Số dư ví cá nhân của người đang hỏi (tổng, đang khóa, khả dụng) và 5 giao dịch gần nhất."; }
    @Override public Map<String, Object> parameters() { return Map.of(); }
    @Override public Set<String> requiredAnyAuthority() { return Set.of("WALLET_VIEW_SELF"); }
    @Override public String dataLabel() { return "ví cá nhân"; }

    @Override
    public ToolResult execute(Map<String, Object> args, ToolContext ctx) {
        WalletResponse wallet = walletService.getMyWallet(ctx.userId());
        List<Map<String, Object>> recent = new ArrayList<>();
        if (ctx.has("WALLET_TRANSACTION_VIEW")) {
            walletService.getMyTransactions(ctx.userId(), null, null, PageRequest.of(0, 5)).getItems().forEach(t -> {
                @SuppressWarnings("unchecked")
                Map<String, Object> m = objectMapper.convertValue(t, Map.class);
                Map<String, Object> slim = new LinkedHashMap<>();
                for (String k : List.of("transactionCode", "direction", "amount", "balanceAfter", "createdAt")) {
                    if (m.get(k) != null) slim.put(k, m.get(k));
                }
                recent.add(slim);
            });
        }
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("balance", wallet.getBalance());
        data.put("lockedBalance", wallet.getLockedBalance());
        data.put("availableBalance", wallet.getAvailableBalance());
        data.put("recentTransactions", recent);

        StringBuilder text = new StringBuilder()
                .append("Số dư ví của bạn: **").append(ToolFormat.money(wallet.getBalance())).append("**")
                .append(" (khả dụng ").append(ToolFormat.money(wallet.getAvailableBalance()))
                .append(", đang khóa ").append(ToolFormat.money(wallet.getLockedBalance())).append(").");
        if (!recent.isEmpty()) {
            text.append("\n\nGiao dịch gần đây:");
            for (Map<String, Object> t : recent) {
                text.append("\n- ").append("DEBIT".equals(t.get("direction")) ? "−" : "+")
                        .append(ToolFormat.money(t.get("amount"))).append(" · ").append(ToolFormat.str(t.get("transactionCode")));
            }
        }
        return ToolResult.of(data, text.toString());
    }
}
