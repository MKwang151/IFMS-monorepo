import type { ApiResponse } from "@/types";

// =============================================================
// Centralized API Client with JWT Token Management
// =============================================================

const TOKEN_KEY = "access_token";
const REFRESH_TOKEN_KEY = "refresh_token";
const SESSION_KEY = "ifms_session";

// --- Token Helpers ---

export function getAccessToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(TOKEN_KEY);
}

export function getRefreshToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(REFRESH_TOKEN_KEY);
}

export function setTokens(accessToken: string, refreshToken: string): void {
  localStorage.setItem(TOKEN_KEY, accessToken);
  localStorage.setItem(REFRESH_TOKEN_KEY, refreshToken);
}

export function startSession(accessToken: string, refreshToken: string): void {
  // A new login must not replay requests initiated by a previous account.
  localStorage.setItem(SESSION_KEY, String(Date.now()) + ":" + Math.random());
  setTokens(accessToken, refreshToken);
  setTokenCookie(accessToken);
}

export function clearTokens(): void {
  localStorage.removeItem(SESSION_KEY);
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(REFRESH_TOKEN_KEY);
  localStorage.removeItem("user_info");
}

// --- Cookie helpers for middleware (SSR-readable) ---

export function setTokenCookie(accessToken: string): void {
  if (typeof document === "undefined") return;
  // Cookie accessible by Next.js middleware (httpOnly=false for client-set cookies)
  document.cookie = `${TOKEN_KEY}=${accessToken}; path=/; max-age=${60 * 60 * 24}; SameSite=Lax`;
}

export function clearTokenCookie(): void {
  if (typeof document === "undefined") return;
  document.cookie = `${TOKEN_KEY}=; path=/; max-age=0`;
}

// --- Core Fetch Wrapper ---

interface FetchOptions extends RequestInit {
  skipAuth?: boolean;
}

class ApiError extends Error {
  constructor(
    public status: number,
    public apiMessage: string,
    public data?: unknown
  ) {
    super(apiMessage);
    this.name = "ApiError";
  }
}

export { ApiError };

function toFriendlyApiMessage(message: string | null | undefined, status?: number): string {
  const raw = (message || "").trim();
  const normalized = raw.toLowerCase();

  if (!raw) {
    return "Không thể xử lý yêu cầu. Vui lòng thử lại.";
  }

  if (
    normalized.includes("usersecuritysettings not found") ||
    normalized.includes("transaction pin has not been set up")
  ) {
    return "Tài khoản chưa thiết lập PIN giao dịch. Vui lòng vào Hồ sơ cá nhân để tạo PIN hoặc liên hệ quản trị viên.";
  }

  if (
    normalized.includes("team leader cannot approve their own request") ||
    normalized.includes("team leader cannot reject their own request")
  ) {
    return "Bạn không thể tự duyệt hoặc từ chối yêu cầu do chính mình tạo.";
  }

  if (normalized.includes("insufficient wallet balance")) {
    if (normalized.includes("debit")) {
      return "Số dư ví nguồn không đủ để thực hiện giao dịch. Vui lòng kiểm tra lại quỹ khả dụng trước khi duyệt.";
    }

    if (normalized.includes("lock")) {
      return "Số dư khả dụng không đủ để giữ tiền cho yêu cầu này. Vui lòng kiểm tra lại quỹ trước khi duyệt.";
    }

    return "Số dư ví không đủ để thực hiện giao dịch này.";
  }

  if (normalized.includes("full authentication is required") || normalized.includes("session expired")) {
    return "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.";
  }

  if (normalized.includes("malformed or unreadable request body")) {
    return "Dữ liệu gửi lên không hợp lệ. Vui lòng kiểm tra lại thông tin.";
  }

  if (normalized.includes("bad credentials")) {
    return "Email hoặc mật khẩu không đúng.";
  }

  if (normalized.includes("access denied") || normalized.includes("forbidden")) {
    return "Bạn không có quyền thực hiện thao tác này.";
  }

  if (status === 404 && normalized.includes("not found")) {
    return "Không tìm thấy dữ liệu phù hợp. Vui lòng tải lại trang và thử lại.";
  }

  if (status && status >= 500) {
    return "Hệ thống đang gặp sự cố. Vui lòng thử lại sau.";
  }

  return raw;
}

interface RefreshAttempt {
  session: string | null;
  result: Promise<string>;
}

let refreshAttempt: RefreshAttempt | undefined;

function storedSession(): string | null {
  return typeof window === "undefined" ? null : localStorage.getItem(SESSION_KEY);
}

function requireSameSession(session: string | null) {
  if (storedSession() !== session) {
    throw new ApiError(409, "Phiên đăng nhập đã thay đổi. Vui lòng thực hiện lại thao tác.");
  }
}

function endExpiredSession(): never {
  clearTokens();
  clearTokenCookie();
  if (typeof window !== "undefined" && window.location.pathname !== "/login") {
    window.location.replace("/login");
  }
  throw new ApiError(401, toFriendlyApiMessage("Session expired", 401));
}

async function renewToken(session: string | null, rejectedAccess: string | null): Promise<string> {
  requireSameSession(session);
  const current = getAccessToken();
  if (current && current !== rejectedAccess) return current;
  const refresh = getRefreshToken();
  if (!refresh) return endExpiredSession();

  const res = await fetch("/api/v1/auth/refresh-token", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refreshToken: refresh }),
  });
  requireSameSession(session);
  if (getRefreshToken() !== refresh) {
    const replacement = getAccessToken();
    if (replacement) return replacement;
    throw new ApiError(401, toFriendlyApiMessage("Session expired", 401));
  }
  if (res.status === 401) return endExpiredSession();
  if (!res.ok) throw new ApiError(res.status, "Chưa thể làm mới phiên đăng nhập. Vui lòng thử lại.");

  const response: ApiResponse<{ accessToken: string; refreshToken: string }> = await res.json();
  requireSameSession(session);
  if (!response.success || !response.data?.accessToken || !response.data.refreshToken) {
    throw new ApiError(502, "Phản hồi làm mới phiên không đầy đủ. Vui lòng thử lại.");
  }
  setTokens(response.data.accessToken, response.data.refreshToken);
  setTokenCookie(response.data.accessToken);
  return response.data.accessToken;
}

function refreshAfterUnauthorized(session: string | null, rejectedAccess: string | null): Promise<string> {
  if (refreshAttempt?.session === session) return refreshAttempt.result;
  const renew = () => renewToken(session, rejectedAccess);
  const result = Promise.resolve(typeof navigator !== "undefined" && navigator.locks
    ? navigator.locks.request("ifms-session-refresh", renew)
    : renew());
  const attempt = { session, result };
  refreshAttempt = attempt;
  return result.finally(() => {
    if (refreshAttempt === attempt) refreshAttempt = undefined;
  });
}

function checkMaintenance(res: Response) {
  if (res.status !== 503) return;
  // A proxy or an individual service can also return 503.
  const maintenance = res.headers.get("X-IFMS-Maintenance") === "true";
  if (maintenance && typeof window !== "undefined"
      && window.location.pathname !== "/maintenance" && window.location.pathname !== "/admin/settings") {
    window.location.replace("/maintenance");
  }
  throw new ApiError(503, maintenance
    ? "Hệ thống đang bảo trì. Vui lòng thử lại sau."
    : "Dịch vụ tạm thời gián đoạn. Vui lòng thử lại.");
}

export async function fetchWithAuth(url: RequestInfo | URL, options: FetchOptions = {}): Promise<Response> {
  const { skipAuth, headers: supplied, ...rest } = options;
  const headers = new Headers(supplied ?? (url instanceof Request ? url.headers : undefined));
  const session = storedSession();
  const sentToken = skipAuth ? null : getAccessToken();
  if (sentToken) headers.set("Authorization", "Bearer " + sentToken);
  const send = () => fetch(url, { ...rest, headers });
  let res = await send();
  if (res.status === 401 && !skipAuth && typeof window !== "undefined") {
    const replacement = await refreshAfterUnauthorized(session, sentToken);
    requireSameSession(session);
    headers.set("Authorization", "Bearer " + replacement);
    res = await send();
  }
  checkMaintenance(res);
  return res;
}

export async function apiClient<T>(
  url: string,
  options: FetchOptions = {}
): Promise<ApiResponse<T>> {
  const headers = new Headers(options.headers);
  if (!(options.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const res = await fetchWithAuth(url, { ...options, headers });
  const json: ApiResponse<T> = await res.json();

  if (!res.ok || !json.success) {
    throw new ApiError(
      res.status,
      toFriendlyApiMessage(json.message || "An error occurred", res.status),
      json
    );
  }

  return json;
}

export async function downloadFile(
  url: string,
  filename: string,
  options: FetchOptions = {}
): Promise<void> {
  const res = await fetchWithAuth(url, { method: "GET", ...options });

  if (!res.ok) {
    let message = "Không thể tải file. Vui lòng thử lại.";

    try {
      const json = await res.json();
      message = toFriendlyApiMessage(json?.message || message, res.status);
    } catch {
      message = toFriendlyApiMessage(message, res.status);
    }

    throw new ApiError(res.status, message);
  }

  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(objectUrl);
}

// --- Convenience Methods ---

function serializeBody(body?: unknown): BodyInit | undefined {
  if (body == null) return undefined;
  if (typeof FormData !== "undefined" && body instanceof FormData) return body;
  return JSON.stringify(body);
}

export const api = {
  get: <T>(url: string, options?: FetchOptions) =>
    apiClient<T>(url, { method: "GET", ...options }),

  post: <T>(url: string, body?: unknown, options?: FetchOptions) =>
    apiClient<T>(url, {
      method: "POST",
      body: serializeBody(body),
      ...options,
    }),

  put: <T>(url: string, body?: unknown, options?: FetchOptions) =>
    apiClient<T>(url, {
      method: "PUT",
      body: serializeBody(body),
      ...options,
    }),

  patch: <T>(url: string, body?: unknown, options?: FetchOptions) =>
    apiClient<T>(url, {
      method: "PATCH",
      body: serializeBody(body),
      ...options,
    }),

  delete: <T>(url: string, options?: FetchOptions) =>
    apiClient<T>(url, { method: "DELETE", ...options }),
};
