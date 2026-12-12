import { RequestStatus, RequestSummaryResponse, RequestType } from "@/types";

const LEGACY_ACCOUNTANT_QUEUE_STATUS = "PENDING_ACCOUNTANT_EXECUTION";

export type RequestStatusLike = RequestStatus | string | null | undefined;

export function normalizeRequestStatus(
  status: RequestStatusLike,
): RequestStatus {
  if (status === LEGACY_ACCOUNTANT_QUEUE_STATUS) {
    return RequestStatus.APPROVED_BY_TEAM_LEADER;
  }

  if (typeof status === "string") {
    const values = Object.values(RequestStatus) as string[];
    if (values.includes(status)) {
      return status as RequestStatus;
    }
  }

  return RequestStatus.PENDING;
}

export function isAccountantQueueStatus(status: RequestStatusLike): boolean {
  const normalized = normalizeRequestStatus(status);
  return normalized === RequestStatus.APPROVED_BY_TEAM_LEADER
    || normalized === RequestStatus.ACCOUNTANT_VERIFIED;
}

const accountantSteps: Partial<Record<RequestType, string>> = {
  [RequestType.ADVANCE]: "Chờ Kế toán giải ngân tạm ứng",
  [RequestType.EXPENSE]: "Chờ Kế toán xác nhận chứng từ",
  [RequestType.REIMBURSE]: "Chờ Kế toán ghi nhận quyết toán",
};

/** The personal list exposes a workflow state, with no assigned individual. */
export function getRequestProcessingStep(type: RequestType | null | undefined, status: RequestStatusLike): string | null {
  const unknown = "Chưa xác định bước xử lý";
  const accountantStep = type && Object.hasOwn(accountantSteps, type) ? accountantSteps[type] : undefined;

  switch (status) {
    case RequestStatus.PENDING:
      if (type === RequestType.PROJECT_TOPUP) return "Chờ Trưởng phòng duyệt";
      if (type === RequestType.DEPARTMENT_TOPUP) return "Chờ CFO duyệt";
      return accountantStep ? "Chờ Trưởng nhóm duyệt" : unknown;
    case LEGACY_ACCOUNTANT_QUEUE_STATUS:
    case RequestStatus.APPROVED_BY_TEAM_LEADER:
      return accountantStep ?? unknown;
    case RequestStatus.ACCOUNTANT_VERIFIED:
      return type === RequestType.EXPENSE ? "Chờ Kế toán thanh toán hoàn chi" : unknown;
    case RequestStatus.APPROVED_BY_MANAGER:
      return type === RequestType.PROJECT_TOPUP ? "Chưa có kết quả cấp vốn" : unknown;
    case RequestStatus.APPROVED_BY_CFO:
      return type === RequestType.DEPARTMENT_TOPUP ? "Chưa có kết quả cấp vốn" : unknown;
    case RequestStatus.PAID:
    case RequestStatus.REJECTED:
    case RequestStatus.CANCELLED:
    case RequestStatus.REVERSED:
      return null;
    default:
      return unknown;
  }
}

export function getPendingSummaryCount(
  summary: RequestSummaryResponse | null | undefined,
): number {
  return summary?.totalPendingApproval ?? 0;
}
