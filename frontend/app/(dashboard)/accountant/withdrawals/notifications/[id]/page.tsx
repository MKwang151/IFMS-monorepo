"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/api-client";
import { formatCurrency, formatDateTime } from "@/lib/format";

type WithdrawalNotice = {
  code: string;
  amount: number;
  status: "PENDING" | "PROCESSING" | "COMPLETED" | "FAILED" | "CANCELLED" | "REJECTED";
  createdAt: string;
};

const labels = {
  PENDING: "Đang chờ xử lý",
  PROCESSING: "Đang xử lý",
  COMPLETED: "Đã hoàn tất",
  FAILED: "Thất bại",
  CANCELLED: "Đã hủy",
  REJECTED: "Đã từ chối",
};

export default function WithdrawalNoticePage() {
  const { id } = useParams<{ id: string }>();
  return <WithdrawalNoticeDetail key={id} id={id} />;
}

function WithdrawalNoticeDetail({ id }: { id: string }) {
  const [notice, setNotice] = useState<WithdrawalNotice>();
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    api.get<WithdrawalNotice>(`/api/v1/notifications/withdrawals/${id}`, { signal: controller.signal })
      .then((response) => setNotice(response.data))
      .catch((failure: Error) => {
        if (!controller.signal.aborted) setError(failure.message);
      });
    return () => controller.abort();
  }, [id]);

  return (
    <section className="mx-auto max-w-2xl space-y-4 rounded-2xl border border-slate-200 bg-white p-6">
      <h1 className="text-xl font-semibold text-slate-900">Chi tiết phiếu rút tiền</h1>
      {error && <p role="alert" className="text-red-700">{error}</p>}
      {!error && !notice && <p role="status">Đang tải phiếu rút tiền…</p>}
      {notice && (
        <dl className="grid grid-cols-2 gap-y-3 text-sm">
          <dt>Mã phiếu</dt><dd className="font-semibold">{notice.code}</dd>
          <dt>Số tiền</dt><dd>{formatCurrency(notice.amount)}</dd>
          <dt>Trạng thái hiện tại</dt><dd>{labels[notice.status]}</dd>
          <dt>Ngày tạo</dt><dd>{formatDateTime(notice.createdAt)}</dd>
        </dl>
      )}
      <Link href="/accountant/withdrawals" className="inline-block text-sm font-medium text-blue-700 hover:underline">
        Danh sách phiếu rút tiền
      </Link>
    </section>
  );
}
