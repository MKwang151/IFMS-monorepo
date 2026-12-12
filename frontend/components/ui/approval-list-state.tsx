interface ApprovalListStateProps {
  error: string | null;
  search: string;
  approved: boolean;
  hasTypeFilter?: boolean;
  onRetry: () => void;
  onClearSearch: () => void;
  onClearType?: () => void;
}

export function ApprovalListState({
  error, search, approved, hasTypeFilter, onRetry, onClearSearch, onClearType,
}: ApprovalListStateProps) {
  const buttonClass = "inline-flex min-h-11 items-center justify-center rounded-xl border border-blue-200 bg-blue-50 px-4 text-sm font-semibold text-blue-700 hover:bg-blue-100 motion-safe:transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600";
  let title = approved ? "Chưa có yêu cầu đã duyệt" : "Hàng chờ duyệt đang trống";
  let description = approved
    ? "Yêu cầu sẽ xuất hiện ở đây sau khi được duyệt."
    : "Yêu cầu mới sẽ xuất hiện tại đây khi được gửi đến bạn.";
  let action: { label: string; run: () => void } | undefined;

  if (error) {
    title = "Không thể tải danh sách yêu cầu";
    description = error;
    action = { label: "Thử lại", run: onRetry };
  } else if (search) {
    title = "Không tìm thấy yêu cầu phù hợp";
    description = `Không có kết quả cho “${search}” trong mục ${approved ? "Đã duyệt" : "Chờ duyệt"}.`;
    action = { label: "Xóa tìm kiếm", run: onClearSearch };
  } else if (hasTypeFilter && onClearType) {
    title = "Không có yêu cầu thuộc loại đã chọn";
    description = "Chọn loại khác hoặc xem tất cả yêu cầu trong mục này.";
    action = { label: "Xem tất cả loại", run: onClearType };
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white px-5 py-9 text-center">
      <div role={error ? "alert" : "status"}>
        <h3 className="text-base font-bold text-slate-900">{title}</h3>
        <p className="mx-auto mt-1 max-w-lg break-words text-sm leading-6 text-slate-600">{description}</p>
      </div>
      {action && <button type="button" className={`mt-4 ${buttonClass}`} onClick={action.run}>{action.label}</button>}
    </div>
  );
}
