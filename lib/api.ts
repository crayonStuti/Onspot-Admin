export const API_URL = process.env.NEXT_PUBLIC_BASE_URL;

export class ApiError extends Error {
  statusCode: number;
  errorName?: string;
  data?: any;

  constructor(
    message: string,
    statusCode: number = 500,
    errorName?: string,
    data?: any,
  ) {
    super(message);
    this.name = "ApiError";
    this.statusCode = statusCode;
    this.errorName = errorName;
    this.data = data;
  }
}

/**
 * Parses response error body properly:
 * Handles array of messages, string message, nested errors, or raw text.
 */
/**
 * Sanitizes user search query to prevent control character injection and limit query length.
 */
export function sanitizeSearchQuery(
  query?: string,
  maxLength: number = 100,
): string {
  if (!query || typeof query !== "string") return "";
  return query
    .replace(/[\x00-\x1F\x7F]/g, "")
    .trim()
    .slice(0, maxLength);
}

/**
 * Sanitizes error messages to prevent internal server stack trace disclosure in production.
 */
export function sanitizeErrorMessage(
  rawMessage: string,
  statusCode: number = 500,
): string {
  if (!rawMessage || typeof rawMessage !== "string") {
    return `Request failed with status ${statusCode}`;
  }
  if (statusCode >= 500 && process.env.NODE_ENV === "production") {
    const sensitivePatterns = [
      /\bat\s+[A-Za-z0-9_.]+\s+\(/i,
      /node_modules/i,
      /TypeError:/i,
      /SyntaxError:/i,
      /MongoError:/i,
      /PostgresError:/i,
      /SQLException:/i,
    ];
    if (sensitivePatterns.some((p) => p.test(rawMessage))) {
      return "An unexpected server error occurred. Please contact support.";
    }
  }
  return rawMessage;
}

function parseErrorMessage(
  errorData: any,
  status: number,
): { message: string; errorName?: string } {
  let message = `Request failed with status ${status}`;
  let errorName = undefined;

  if (errorData && typeof errorData === "object") {
    if (errorData.error && typeof errorData.error === "string") {
      errorName = errorData.error;
    }

    if (
      typeof errorData.message === "string" &&
      errorData.message.trim().length > 0
    ) {
      message = errorData.message;
    } else if (
      Array.isArray(errorData.message) &&
      errorData.message.length > 0
    ) {
      message = errorData.message.join(". ");
    } else if (errorData.error && typeof errorData.error === "string") {
      message = errorData.error;
    } else if (errorData.msg && typeof errorData.msg === "string") {
      message = errorData.msg;
    }
  } else if (typeof errorData === "string" && errorData.trim().length > 0) {
    message = errorData;
  }

  message = sanitizeErrorMessage(message, status);

  return { message, errorName };
}

/**
 * Validates whether an outbound request destination is safe to receive the Authorization Bearer token.
 * Prevents token leakage to external services (e.g. S3 buckets, CDNs, external APIs).
 */
export function shouldAttachAuthHeader(
  targetUrl: string,
  baseUrl?: string,
): boolean {
  if (!targetUrl) return false;
  // Relative paths always belong to local/backend proxy
  if (targetUrl.startsWith("/")) return true;
  if (!targetUrl.startsWith("http://") && !targetUrl.startsWith("https://"))
    return true;

  try {
    const targetOrigin = new URL(targetUrl).origin;
    if (!baseUrl) return false;
    const backendOrigin = new URL(baseUrl).origin;
    return targetOrigin === backendOrigin;
  } catch {
    return false;
  }
}

export const INACTIVITY_TIMEOUT_MS = 24 * 60 * 60 * 1000; // 1 Day (24 Hours)
export const ABSOLUTE_SESSION_MAX_MS = 7 * 24 * 60 * 60 * 1000; // 7 Days

export const AUTH_COOKIE_NAMES = [
  "auth-token",
  "session-created",
  "last-active",
  "token",
  "authToken",
  "refreshToken",
  "session",
] as const;

export function getStoredToken(): string | null {
  if (typeof window === "undefined") return null;
  if (!isSessionValid()) return null;
  return localStorage.getItem("authToken");
}

export function getStoredRefreshToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem("refreshToken");
}

export function getCookieSecurityFlag(): string {
  if (typeof window !== "undefined" && window.location.protocol === "https:") {
    return "; Secure";
  }
  return "";
}

export function setAuthSession(
  token: string,
  user: any,
  refreshToken?: string,
) {
  if (typeof window === "undefined") return;
  const now = Date.now();
  localStorage.setItem("authToken", token);
  if (refreshToken) {
    localStorage.setItem("refreshToken", refreshToken);
  }
  localStorage.setItem("user", JSON.stringify(user));
  localStorage.setItem("isLoggedIn", "true");
  localStorage.setItem("sessionCreatedAt", String(now));
  localStorage.setItem("lastActiveAt", String(now));

  const maxExpires = new Date(now + ABSOLUTE_SESSION_MAX_MS);
  const sec = getCookieSecurityFlag();
  document.cookie = `auth-token=${token}; path=/; expires=${maxExpires.toUTCString()}; SameSite=Lax${sec}`;
  document.cookie = `session-created=${now}; path=/; expires=${maxExpires.toUTCString()}; SameSite=Lax${sec}`;
  document.cookie = `last-active=${now}; path=/; expires=${maxExpires.toUTCString()}; SameSite=Lax${sec}`;
}

export function touchActivity() {
  if (typeof window === "undefined") return;
  const now = Date.now();
  localStorage.setItem("lastActiveAt", String(now));
  const maxExpires = new Date(now + ABSOLUTE_SESSION_MAX_MS);
  const sec = getCookieSecurityFlag();
  document.cookie = `last-active=${now}; path=/; expires=${maxExpires.toUTCString()}; SameSite=Lax${sec}`;
}

export function isSessionValid(): boolean {
  if (typeof window === "undefined") return false;
  const token = localStorage.getItem("authToken");
  if (!token) return false;

  const now = Date.now();
  const sessionCreatedAt = Number(
    localStorage.getItem("sessionCreatedAt") || 0,
  );
  const lastActiveAt = Number(localStorage.getItem("lastActiveAt") || 0);

  // 1. Check 7-day absolute session expiration
  if (
    sessionCreatedAt > 0 &&
    now - sessionCreatedAt > ABSOLUTE_SESSION_MAX_MS
  ) {
    console.warn("Session expired: 7-day absolute lifetime exceeded.");
    clearAuthSession();
    return false;
  }

  // 2. Check 1-day inactivity timeout
  if (lastActiveAt > 0 && now - lastActiveAt > INACTIVITY_TIMEOUT_MS) {
    console.warn("Session expired: 24-hour inactivity timeout reached.");
    clearAuthSession();
    return false;
  }

  return true;
}

export function clearAuthSession() {
  if (typeof window === "undefined") return;

  // Clear local and session storage
  try {
    localStorage.removeItem("authToken");
    localStorage.removeItem("refreshToken");
    localStorage.removeItem("user");
    localStorage.removeItem("isLoggedIn");
    localStorage.removeItem("sessionCreatedAt");
    localStorage.removeItem("lastActiveAt");
    sessionStorage.clear();
  } catch (err) {
    console.warn("Storage clear error:", err);
  }

  // Clear cookies comprehensively across all domain and path combinations
  const knownCookies = AUTH_COOKIE_NAMES;

  const hostname = window.location.hostname;
  const domains = ["", hostname, `.${hostname}`];
  if (hostname === "localhost" || hostname === "127.0.0.1") {
    domains.push("localhost", ".localhost");
  }

  const paths = ["/", ""];

  // Helper to expire a cookie with multiple attribute combinations
  const expireCookie = (name: string) => {
    domains.forEach((dom) => {
      paths.forEach((pth) => {
        const domStr = dom ? `; domain=${dom}` : "";
        const pthStr = pth ? `; path=${pth}` : "";
        document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT${pthStr}${domStr}`;
        document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT${pthStr}${domStr}; SameSite=Lax`;
        document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT${pthStr}${domStr}; SameSite=Strict`;
      });
    });
  };

  knownCookies.forEach(expireCookie);

  // Clear any extra cookies currently present in document.cookie
  try {
    document.cookie.split(";").forEach((cookieStr) => {
      const trimmed = cookieStr.trim();
      const eqPos = trimmed.indexOf("=");
      const name = eqPos > -1 ? trimmed.substring(0, eqPos) : trimmed;
      if (name) {
        expireCookie(name);
      }
    });
  } catch (err) {
    console.warn("Cookie parse clear error:", err);
  }

  // Also trigger local Next.js logout API to clear server/HttpOnly cookies
  try {
    fetch("/api/auth/logout", {
      method: "POST",
      credentials: "include",
    }).catch(() => {});
  } catch {
    // Ignore fetch failure
  }
}

let refreshPromise: Promise<string> | null = null;

export async function refreshTokenApi(
  customRefreshToken?: string,
): Promise<{ idToken: string; refreshToken?: string }> {
  const refreshToken = customRefreshToken || getStoredRefreshToken();
  if (!refreshToken) {
    clearAuthSession();
    throw new ApiError("No refresh token stored", 401);
  }

  const url = `${API_URL}/auth/refresh-token`;
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ refreshToken }),
  });

  if (!response.ok) {
    let errorBody: any = null;
    try {
      errorBody = await response.json();
    } catch {
      try {
        errorBody = await response.text();
      } catch {
        errorBody = null;
      }
    }
    const { message, errorName } = parseErrorMessage(
      errorBody,
      response.status,
    );
    // If refresh token call fails, force full logout
    clearAuthSession();
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("onSpot:unauthorized", {
          detail: { reason: "refresh_failed" },
        }),
      );
    }
    throw new ApiError(message, response.status, errorName, errorBody);
  }

  const data = await response.json();
  const newIdToken =
    data.idToken ||
    data.token ||
    data.accessToken ||
    data.data?.idToken ||
    data.data?.token ||
    data.data?.accessToken;

  const newRefreshToken =
    data.refreshToken || data.data?.refreshToken || refreshToken;

  if (!newIdToken) {
    clearAuthSession();
    throw new ApiError("Failed to extract refreshed token from response", 500);
  }

  if (typeof window !== "undefined") {
    localStorage.setItem("authToken", newIdToken);
    if (newRefreshToken) {
      localStorage.setItem("refreshToken", newRefreshToken);
    }
    touchActivity();
    const sessionCreatedAt = Number(
      localStorage.getItem("sessionCreatedAt") || Date.now(),
    );
    const maxExpires = new Date(sessionCreatedAt + ABSOLUTE_SESSION_MAX_MS);
    const sec = getCookieSecurityFlag();
    document.cookie = `auth-token=${newIdToken}; path=/; expires=${maxExpires.toUTCString()}; SameSite=Lax${sec}`;
  }

  return { idToken: newIdToken, refreshToken: newRefreshToken };
}

export async function fetchApi<T = any>(
  endpoint: string,
  options: RequestInit = {},
  isRetry: boolean = false,
): Promise<T> {
  const isAuthEndpoint =
    endpoint.includes("/auth/login") ||
    endpoint.includes("/auth/refresh-token") ||
    endpoint.includes("/auth/register");

  // Validate session timeout on protected calls
  if (!isAuthEndpoint && typeof window !== "undefined" && !isSessionValid()) {
    clearAuthSession();
    window.dispatchEvent(
      new CustomEvent("onSpot:unauthorized", {
        detail: { reason: "session_expired" },
      }),
    );
    throw new ApiError("Session expired. Please log in again.", 401);
  }

  const token =
    typeof window !== "undefined" ? localStorage.getItem("authToken") : null;
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string>),
  };

  const url = endpoint.startsWith("http") ? endpoint : `${API_URL}${endpoint}`;

  if (
    token &&
    !headers["Authorization"] &&
    shouldAttachAuthHeader(url, API_URL)
  ) {
    headers["Authorization"] = `Bearer ${token}`;
  } else if (!shouldAttachAuthHeader(url, API_URL)) {
    // Explicitly delete any leaked Authorization header for third-party targets
    delete headers["Authorization"];
  }

  // Set default JSON Content-Type only if body is not FormData
  if (
    options.body &&
    !(options.body instanceof FormData) &&
    !headers["Content-Type"]
  ) {
    headers["Content-Type"] = "application/json";
  }

  const response = await fetch(url, {
    cache: "no-store",
    ...options,
    headers,
  });

  if (!response.ok) {
    // Check if 401 and we can attempt a token refresh
    const isAuthRefreshEndpoint = endpoint.includes("/auth/refresh-token");
    const storedRefreshToken = getStoredRefreshToken();

    if (
      response.status === 401 &&
      !isRetry &&
      !isAuthRefreshEndpoint &&
      storedRefreshToken
    ) {
      try {
        if (!refreshPromise) {
          refreshPromise = refreshTokenApi()
            .then((res) => res.idToken)
            .finally(() => {
              refreshPromise = null;
            });
        }
        const newToken = await refreshPromise;

        // Retry the failed request with the new token
        const retryHeaders = {
          ...headers,
          Authorization: `Bearer ${newToken}`,
        };

        return await fetchApi<T>(
          endpoint,
          { ...options, headers: retryHeaders },
          true,
        );
      } catch (refreshErr) {
        console.warn("Auto token refresh failed:", refreshErr);
        clearAuthSession();
        if (typeof window !== "undefined") {
          window.dispatchEvent(
            new CustomEvent("onSpot:unauthorized", {
              detail: { reason: "refresh_failed" },
            }),
          );
        }
      }
    }

    let errorBody: any = null;
    try {
      errorBody = await response.json();
    } catch {
      try {
        errorBody = await response.text();
      } catch {
        errorBody = null;
      }
    }

    const { message, errorName } = parseErrorMessage(
      errorBody,
      response.status,
    );

    if (response.status === 401 && typeof window !== "undefined") {
      clearAuthSession();
      window.dispatchEvent(
        new CustomEvent("onSpot:unauthorized", {
          detail: { reason: "unauthorized" },
        }),
      );
    }

    throw new ApiError(message, response.status, errorName, errorBody);
  }

  // Successful authenticated response: touch activity timestamp
  if (!isAuthEndpoint && typeof window !== "undefined") {
    touchActivity();
  }

  // Handle empty or 204 responses
  if (response.status === 204) {
    return {} as T;
  }

  const contentType = response.headers.get("content-type");
  if (contentType && contentType.includes("application/json")) {
    return (await response.json()) as T;
  }
  return (await response.text()) as unknown as T;
}

/* =========================================================================
   AUTH API
   ========================================================================= */

export interface LoginResponse {
  idToken: string;
  refreshToken?: string;
  expiresIn?: string;
  user: {
    id?: string;
    uid?: string;
    email: string;
    first_name?: string;
    last_name?: string;
    role?: string;
    photoURL?: string;
    [key: string]: any;
  };
}

export async function loginWithCredentials(body: {
  email: string;
  password: string;
}): Promise<LoginResponse> {
  return await fetchApi<LoginResponse>("/auth/login", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export async function validateToken(): Promise<any> {
  return await fetchApi("/user-profile/me");
}

export async function getMyProfile(): Promise<any> {
  return await fetchApi("/user-profile/me");
}

export async function updateMyProfile(data: FormData | any): Promise<any> {
  const isFormData = data instanceof FormData;
  return await fetchApi("/user-profile/me", {
    method: "PUT",
    body: isFormData ? data : JSON.stringify(data),
  });
}

export async function changePasswordApi(data: {
  currentPassword: string;
  newPassword: string;
}): Promise<any> {
  return await fetchApi("/auth/change-password", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export async function logoutApi(): Promise<any> {
  // 1. Call local server route to clear HttpOnly cookies and send Clear-Site-Data
  try {
    if (typeof window !== "undefined") {
      await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "include",
      });
    }
  } catch (err) {
    console.warn("Local logout route warning:", err);
  }

  // 2. Call external backend logout API
  try {
    return await fetchApi("/auth/logout", {
      method: "POST",
      body: JSON.stringify({ action: "LOGOUT" }),
    });
  } catch (err) {
    console.warn("Logout API call warning:", err);
  } finally {
    clearAuthSession();
  }
}

/* =========================================================================
   USERS API
   ========================================================================= */

export interface UserItem {
  id: string;
  firebase_uid?: string;
  first_name?: string;
  last_name?: string;
  display_name?: string;
  email: string;
  role?: string;
  status?: string;
  state?: string;
  created_at?: string;
  updated_at?: string;
  profile?: {
    current_tier?: string;
    profile_picture?: string | null;
    state?: string;
    phone?: string;
    membership?: {
      name?: string;
    };
    [key: string]: any;
  };
  location?: {
    latitude: number;
    longitude: number;
    logged_at?: string;
  } | null;
  [key: string]: any;
}

export interface UsersResponse {
  data: {
    users: UserItem[];
    pagination: {
      currentPage: number;
      totalPages: number;
      totaldata: number;
      limit: number;
    };
  };
}

export interface UsersFilterParams {
  page?: number;
  limit?: number;
  search?: string;
  status?: string;
  plan_level?: string;
  state_name?: string;
  joined_at?: string;
  sortBy?: string;
  sortOrder?: string;
  id?: string;
}

export async function getUsers(
  pageOrParams: number | UsersFilterParams = 1,
  limit: number = 10,
  search: string = "",
  status: string = "",
  sortBy: string = "created_at",
  sortOrder: string = "DESC",
): Promise<UsersResponse> {
  const params = new URLSearchParams();

  if (typeof pageOrParams === "object" && pageOrParams !== null) {
    const {
      page,
      limit: l,
      search: s = "",
      status: st = "",
      plan_level = "",
      state_name = "",
      joined_at = "",
      sortBy: sb = "created_at",
      sortOrder: so = "DESC",
      id = "",
    } = pageOrParams;

    if (page !== undefined && page !== null) {
      params.append("page", String(page));
    }
    if (l !== undefined && l !== null) {
      params.append("limit", String(l));
    }
    if (sb) params.append("sortBy", sb);
    if (so) params.append("sortOrder", so);
    if (s && s.trim()) params.append("search", sanitizeSearchQuery(s));
    if (st && st !== "all") params.append("status", st);
    if (plan_level && plan_level !== "all")
      params.append("plan_level", plan_level.toLowerCase());
    if (state_name && state_name !== "all")
      params.append("state_name", state_name);
    if (joined_at) params.append("joined_at", joined_at);
    if (id) params.append("id", id);
  } else {
    if (pageOrParams !== undefined && pageOrParams !== null) {
      params.append("page", String(pageOrParams));
    }
    if (limit !== undefined && limit !== null) {
      params.append("limit", String(limit));
    }
    if (sortBy) params.append("sortBy", sortBy);
    if (sortOrder) params.append("sortOrder", sortOrder);
    if (search && search.trim())
      params.append("search", sanitizeSearchQuery(search));
    if (status && status !== "all") params.append("status", status);
  }

  return await fetchApi<UsersResponse>(`/auth/users?${params.toString()}`);
}

export interface LiveMapUsersParams {
  minLat?: number | string;
  maxLat?: number | string;
  minLng?: number | string;
  maxLng?: number | string;
  zoomLevel?: number | string;
  cluster?: boolean;
  clusterRadius?: number;
  search?: string;
  status?: string;
  plan_level?: string;
  state_name?: string;
  joined_at?: string;
}

export interface LiveMapCluster {
  type: "cluster";
  cluster_id: number;
  point_count: number;
  point_count_abbreviated: string | number;
  latitude: number;
  longitude: number;
  expansion_zoom: number;
  bounds?: {
    minLat: number;
    maxLat: number;
    minLng: number;
    maxLng: number;
  };
  users?: Array<{
    id: string;
    display_name: string;
    email: string;
    profile_picture?: string | null;
  }>;
}

export interface LiveMapPoint extends Partial<UserItem> {
  type?: "point";
  presence_status?: string;
  last_activity_at?: string;
  location?: {
    latitude: number;
    longitude: number;
    logged_at?: string;
  };
  profile?: any;
  licenses?: any[];
}

export type LiveMapItem = LiveMapCluster | LiveMapPoint;

export interface LiveMapSummary {
  total_active_users: number;
  returned_items: number;
  cluster_count: number;
  point_count: number;
}

export interface LiveMapResponse {
  clustered: boolean;
  zoomLevel: number;
  summary: LiveMapSummary;
  data: LiveMapItem[];
}

export async function getLiveMapUsers(
  params: LiveMapUsersParams,
): Promise<any> {
  const query = new URLSearchParams();
  if (params.minLat !== undefined && params.minLat !== null) {
    query.append("minLat", String(params.minLat));
  }
  if (params.maxLat !== undefined && params.maxLat !== null) {
    query.append("maxLat", String(params.maxLat));
  }
  if (params.minLng !== undefined && params.minLng !== null) {
    query.append("minLng", String(params.minLng));
  }
  if (params.maxLng !== undefined && params.maxLng !== null) {
    query.append("maxLng", String(params.maxLng));
  }
  if (params.zoomLevel !== undefined && params.zoomLevel !== null) {
    query.append("zoomLevel", String(params.zoomLevel));
  }

  // Backend clustering parameters (as per backend-clustering-specification.md)
  query.append("cluster", params.cluster !== false ? "true" : "false");
  if (params.clusterRadius !== undefined) {
    query.append("clusterRadius", String(params.clusterRadius));
  }

  if (params.search && params.search.trim()) {
    query.append("search", sanitizeSearchQuery(params.search));
  }
  if (params.status && params.status !== "all") {
    query.append("status", params.status);
  }
  if (params.plan_level && params.plan_level !== "all") {
    query.append("plan_level", params.plan_level.toLowerCase());
  }
  if (params.state_name && params.state_name !== "all") {
    query.append("state_name", params.state_name);
  }
  if (params.joined_at) {
    query.append("joined_at", params.joined_at);
  }

  // console.log(`/admin/users/live-map?${query.toString()}`);

  return await fetchApi(`/admin/users/live-map?${query.toString()}`);
}

export async function getUserById(userId: string): Promise<any> {
  try {
    return await fetchApi(`/auth/users?id=${userId}`);
  } catch {
    return await fetchApi(`/user-profile/${userId}`);
  }
}

export async function deleteUser(userId: string): Promise<any> {
  return await fetchApi(`/auth/users/${userId}`, {
    method: "DELETE",
  });
}

export async function registerUser(userData: any): Promise<any> {
  return await fetchApi("/admin/add-users", {
    method: "POST",
    body: JSON.stringify(userData),
  });
}

export async function updateUserProfile(
  userId: string,
  data: any,
): Promise<any> {
  const isFormData = data instanceof FormData;
  return await fetchApi(`/user-profile/${userId}`, {
    method: "PUT",
    body: isFormData ? data : JSON.stringify(data),
  });
}

export async function changeUserPassword(
  userId: string,
  newPassword: string,
): Promise<any> {
  return await fetchApi(`/admin/users/${userId}/change-password`, {
    method: "POST",
    body: JSON.stringify({ newPassword }),
  });
}

export async function getUserLicenses(userId: string): Promise<any> {
  try {
    const res = await getUserById(userId);
    const user = res?.data?.user || res?.user || res?.data || res;
    if (user && Array.isArray(user.licenses)) {
      return user.licenses;
    }
  } catch (err) {
    console.warn("getUserLicenses fallback error:", err);
  }
  return await fetchApi(`/licenses?user_id=${userId}`);
}

export async function getUserBookmarks(email: string): Promise<any> {
  return await fetchApi(
    `/resource-bookmarks/user/me?email=${encodeURIComponent(email)}`,
  );
}

export async function getUserMapPins(
  email: string,
  limit: number = 10,
): Promise<any> {
  const params = new URLSearchParams({ email, limit: String(limit) });
  return await fetchApi(`/map/pins?${params.toString()}`);
}

/* =========================================================================
   MEMBERSHIPS & STATES
   ========================================================================= */

export async function getMemberships(
  page: number = 1,
  limit: number = 100,
): Promise<any> {
  const params = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });
  return await fetchApi(`/memberships?${params.toString()}`);
}

export async function getMembershipById(membershipId: string): Promise<any> {
  return await fetchApi(`/membership/${membershipId}`);
}

export async function createMembership(data: any): Promise<any> {
  const isFormData = data instanceof FormData;
  return await fetchApi("/memberships", {
    method: "POST",
    body: isFormData ? data : JSON.stringify(data),
  });
}

export async function updateMembership(
  membershipId: string,
  data: any,
): Promise<any> {
  const isFormData = data instanceof FormData;
  return await fetchApi(`/memberships/${membershipId}`, {
    method: "PUT",
    body: isFormData ? data : JSON.stringify(data),
  });
}

export async function deleteMembership(membershipId: string): Promise<any> {
  return await fetchApi(`/membership/${membershipId}`, {
    method: "DELETE",
  });
}

export interface AdminMembershipSummaryMetric {
  count: number;
  weekly_change?: number;
  trend?: "up" | "down" | "flat" | string;
  formatted_text?: string;
  rate_percentage?: number;
}

export interface AdminMembershipTierItem {
  membership_id: string;
  name: string;
  user_count: number;
  percentage?: number;
}

export interface AdminMembershipSummaryCards {
  total_subscribers?: AdminMembershipSummaryMetric;
  monthly_recurring_revenue?: AdminMembershipSummaryMetric;
  mrr?: AdminMembershipSummaryMetric;
  annual_recurring_revenue?: AdminMembershipSummaryMetric;
  arr?: AdminMembershipSummaryMetric;
  premium_members?: AdminMembershipSummaryMetric;
  churn_rate?: AdminMembershipSummaryMetric;
}

export interface AdminMembershipOverviewData {
  summary?: AdminMembershipSummaryCards;
  summary_cards?: AdminMembershipSummaryCards;
  tier_breakdown?: AdminMembershipTierItem[];
  plans?: any[];
}

export interface AdminMembershipOverviewResponse {
  message?: string;
  data?: AdminMembershipOverviewData;
  summary_cards?: AdminMembershipSummaryCards;
  plans?: any[];
}

export async function getAdminMembershipOverview(): Promise<AdminMembershipOverviewResponse> {
  return await fetchApi<AdminMembershipOverviewResponse>(
    "/memberships?admin_overview=true",
  );
}

/* =========================================================================
   STATES API
   ========================================================================= */

export interface StateItem {
  state_id: string;
  state_code: string;
  state_name: string;
  state_flag_image?: string;
  state_description?: string;
  created_at?: string;
  updated_at?: string;
  [key: string]: any;
}

export async function getStates(
  page: number = 1,
  limit: number = 100,
  search: string = "",
): Promise<any> {
  const params = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });
  if (search && search.trim()) {
    params.append("search", sanitizeSearchQuery(search));
  }
  return await fetchApi(`/states?${params.toString()}`);
}

export async function getStateById(stateId: string): Promise<any> {
  return await fetchApi(`/states/${stateId}`);
}

export async function createState(data: any): Promise<any> {
  const isFormData = data instanceof FormData;
  return await fetchApi("/states", {
    method: "POST",
    body: isFormData ? data : JSON.stringify(data),
  });
}

export async function updateState(stateId: string, data: any): Promise<any> {
  const isFormData = data instanceof FormData;
  if (!isFormData && data && typeof data === "object") {
    delete data.state_code;
  }
  return await fetchApi(`/states/${stateId}`, {
    method: "PUT",
    body: isFormData ? data : JSON.stringify(data),
  });
}

export async function deleteState(stateId: string): Promise<any> {
  return await fetchApi(`/states/${stateId}`, { method: "DELETE" });
}

/* =========================================================================
   LICENSE ISSUERS API
   ========================================================================= */

export interface LicenseIssuerItem {
  id: string;
  organisation: string;
  state_id?: string | number | null;
  agency_website?: string | null;
  state?: any;
  state_name?: string;
  created_at?: string;
  updated_at?: string;
  [key: string]: any;
}

export interface LicenseIssuerInput {
  organisation: string;
  state_id?: string | number | null;
  agency_website?: string | null;
  [key: string]: any;
}

export async function getLicenseIssuers(
  page: number = 1,
  limit: number = 10,
  search: string = "",
  state_id?: string,
): Promise<any> {
  const params = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });
  if (search && search.trim())
    params.append("search", sanitizeSearchQuery(search));
  if (state_id && state_id !== "all") params.append("state_id", state_id);
  return await fetchApi(`/license-issuers?${params.toString()}`);
}

export async function createLicenseIssuer(
  data: LicenseIssuerInput,
): Promise<any> {
  return await fetchApi("/license-issuers", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export async function updateLicenseIssuer(
  issuerId: string,
  data: LicenseIssuerInput,
): Promise<any> {
  return await fetchApi(`/license-issuers/${issuerId}`, {
    method: "PUT",
    body: JSON.stringify(data),
  });
}

export async function deleteLicenseIssuer(issuerId: string): Promise<any> {
  return await fetchApi(`/license-issuers/${issuerId}`, { method: "DELETE" });
}

/* =========================================================================
   RESOURCES API
   ========================================================================= */

export interface ResourceItem {
  id: string;
  title: string;
  description?: string;
  resource_type?: string;
  resource_url?: string;
  resource_file?: string | null;
  category?: string;
  category_icon?: string | null;
  content?: string;
  is_published?: boolean | number | string;
  state_id?: string | number;
  state_name?: string;
  state?: any;
  created_at?: string;
  updated_at?: string;
  seasonalData?: any;
  [key: string]: any;
}

export interface GetAdminResourcesParams {
  page?: number;
  limit?: number;
  search?: string;
  state_id?: string;
  activity?: string;
  category?: string;
  type?: string;
  types?: string;
  is_published?: string | boolean;
  last_updated?: string;
  timeframe?: string;
  start_date?: string;
  end_date?: string;
  sortBy?:
    | "created_at"
    | "resource_type"
    | "category"
    | "is_published"
    | string;
  sortOrder?: "ASC" | "DESC" | string;
}

export async function getAdminResources(
  paramsOrPage: number | GetAdminResourcesParams = 1,
  limit: number = 10,
  search: string = "",
  state_id: string = "",
  extraFilters?: {
    activity?: string;
    category?: string;
    type?: string;
    types?: string;
    is_published?: string | boolean;
    last_updated?: string;
    timeframe?: string;
    start_date?: string;
    end_date?: string;
    sortBy?: string;
    sortOrder?: string;
  },
): Promise<any> {
  let paramsObj: GetAdminResourcesParams = {};

  if (typeof paramsOrPage === "object" && paramsOrPage !== null) {
    paramsObj = { ...paramsOrPage };
  } else {
    paramsObj = {
      page: paramsOrPage,
      limit,
      search,
      state_id,
      ...extraFilters,
    };
  }

  const params = new URLSearchParams();
  if (paramsObj.page) params.append("page", String(paramsObj.page));
  if (paramsObj.limit) params.append("limit", String(paramsObj.limit));
  if (paramsObj.search && paramsObj.search.trim()) {
    params.append("search", sanitizeSearchQuery(paramsObj.search));
  }
  if (paramsObj.state_id && paramsObj.state_id !== "all") {
    params.append("state_id", paramsObj.state_id);
  }
  if (paramsObj.activity && paramsObj.activity !== "all") {
    params.append("activity", paramsObj.activity);
  }
  if (paramsObj.category && paramsObj.category !== "all") {
    params.append("category", paramsObj.category);
  }
  if (paramsObj.type && paramsObj.type !== "all") {
    params.append("type", paramsObj.type);
    params.append("types", paramsObj.type);
  } else if (paramsObj.types && paramsObj.types !== "all") {
    params.append("type", paramsObj.types);
    params.append("types", paramsObj.types);
  }
  if (
    paramsObj.is_published !== undefined &&
    paramsObj.is_published !== null &&
    paramsObj.is_published !== "" &&
    paramsObj.is_published !== "all"
  ) {
    params.append("is_published", String(paramsObj.is_published));
  }
  if (paramsObj.last_updated && paramsObj.last_updated !== "all") {
    params.append("last_updated", paramsObj.last_updated);
  }
  if (paramsObj.timeframe && paramsObj.timeframe !== "all") {
    params.append("timeframe", paramsObj.timeframe);
    if (!params.has("last_updated")) {
      params.append("last_updated", paramsObj.timeframe);
    }
  } else if (
    paramsObj.last_updated &&
    paramsObj.last_updated !== "all" &&
    !params.has("timeframe")
  ) {
    params.append("timeframe", paramsObj.last_updated);
  }
  if (paramsObj.start_date) {
    params.append("start_date", paramsObj.start_date);
  }
  if (paramsObj.end_date) {
    params.append("end_date", paramsObj.end_date);
  }
  if (paramsObj.sortBy) {
    params.append("sortBy", paramsObj.sortBy);
  }
  if (paramsObj.sortOrder) {
    params.append("sortOrder", paramsObj.sortOrder);
  }

  return await fetchApi(`/resources/admin/all?${params.toString()}`);
}

export async function getAdminResourceById(resourceId: string): Promise<any> {
  return await fetchApi(`/resources/admin/${resourceId}`);
}

export async function createResource(data: any): Promise<any> {
  const isFormData = data instanceof FormData;
  return await fetchApi("/resources", {
    method: "POST",
    body: isFormData ? data : JSON.stringify(data),
  });
}

export async function updateResource(
  resourceId: string,
  data: any,
): Promise<any> {
  const isFormData = data instanceof FormData;
  return await fetchApi(`/resources/${resourceId}`, {
    method: "PUT",
    body: isFormData ? data : JSON.stringify(data),
  });
}

export async function deleteResource(resourceId: string): Promise<any> {
  return await fetchApi(`/resource/${resourceId}`, {
    method: "DELETE",
  });
}

export async function getLicenseTypes(): Promise<any> {
  return await fetchApi("/licenses/types");
}

/* =========================================================================
   ADMIN LICENSE TYPES & CATEGORIES CRUD
   ========================================================================= */

export interface LicenseTypeCategoryItem {
  id: string;
  name: string;
  license_type_id?: string;
  created_by?: string | null;
  updated_by?: string | null;
  created_at?: string;
  updated_at?: string;
  [key: string]: any;
}

export interface AdminLicenseTypeItem {
  id: string;
  name: string;
  created_by?: string | null;
  updated_by?: string | null;
  created_at?: string;
  updated_at?: string;
  categories?: LicenseTypeCategoryItem[];
  [key: string]: any;
}

export async function getAdminLicenseTypes(params?: {
  search?: string;
  page?: number;
  limit?: number;
}): Promise<{
  data: AdminLicenseTypeItem[];
  pagination?: {
    currentPage: number;
    totalPages: number;
    totalItems: number;
    itemsPerPage: number;
  };
  message?: string;
}> {
  const query = new URLSearchParams();
  if (params?.page !== undefined && params.page !== null) {
    query.append("page", String(params.page));
  }
  if (params?.limit !== undefined && params.limit !== null) {
    query.append("limit", String(params.limit));
  }
  if (params?.search && params.search.trim()) {
    query.append("search", params.search.trim());
  }
  const qs = query.toString();
  return await fetchApi(
    qs ? `/admin/license-types?${qs}` : "/admin/license-types",
  );
}

export interface LicenseTypeCategoryInput {
  id?: string;
  name: string;
}

export async function createAdminLicenseType(data: {
  name: string;
  categories?: Array<LicenseTypeCategoryInput | string>;
}): Promise<any> {
  return await fetchApi("/admin/license-types", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export async function updateAdminLicenseType(
  id: string,
  data: {
    name?: string;
    categories?: Array<LicenseTypeCategoryInput | string>;
  },
): Promise<any> {
  return await fetchApi(`/admin/license-types/${id}`, {
    method: "PUT",
    body: JSON.stringify(data),
  });
}

export async function deleteAdminLicenseType(id: string): Promise<any> {
  return await fetchApi(`/admin/license-types/${id}`, {
    method: "DELETE",
  });
}

/* =========================================================================
   MAP PINS / GPS ACTIVITY
   ========================================================================= */

export interface AdminPinUser {
  id: string;
  first_name?: string | null;
  last_name?: string | null;
  display_name?: string | null;
  username?: string | null;
  email: string;
  profile_picture?: string | null;
  state?: string | null;
}

export interface AdminPinState {
  state_id?: string;
  state_code?: string;
  state_name: string;
  state_flag_image?: string | null;
}

export interface AdminPinSummary {
  total_pins:
    | number
    | {
        count?: number;
        last_30_days_count?: number;
        previous_30_days_count?: number;
        change_vs_last_30_days?: number;
        change_30d?: number;
        delta?: number;
        weekly_change?: number;
        trend?: "up" | "down" | "flat" | string;
        formatted_text?: string;
      };
  total_tag_types?:
    | number
    | {
        count?: number;
        formatted_text?: string;
      };
  most_tagged_state?: {
    state_id: string;
    state_name: string;
    state_code: string;
    pin_count: number;
    trend?: "up" | "down" | "flat" | string;
    formatted_text?: string;
  } | null;
  most_active_user?: {
    id: string;
    first_name?: string | null;
    last_name?: string | null;
    display_name?: string | null;
    username?: string | null;
    email: string;
    profile_picture?: string | null;
    pin_count: number;
    trend?: "up" | "down" | "flat" | string;
    formatted_text?: string;
  } | null;
  shared_publicly?: {
    count: number;
    percentage: number;
  };
}

export interface ActivityOverviewPoint {
  label?: string;
  week?: string;
  count: number;
  start_date: string;
  end_date: string;
}

export interface ActivityOverviewObject {
  filter?: string;
  data: ActivityOverviewPoint[];
}

export interface TopStateByPins {
  state_id: string;
  state_name: string;
  state_code: string;
  state_flag_image?: string | null;
  pin_count: number;
}

export interface MapPinItem {
  id: string;
  user_id?: string;
  latitude: string | number;
  longitude: string | number;
  visibility: string;
  is_public?: boolean;
  description?: string | null;
  tagged_location?: string;
  location_name?: string;
  title?: string;
  loc?: string;
  created_at?: string;
  updated_at?: string;
  user?: AdminPinUser | any;
  state?: AdminPinState | any;
  state_name?: string;
  tag_type?: any;
  type?: any;
  tags?: { id: string; name: string }[];
  [key: string]: any;
}

export interface GetAdminPinsParams {
  page?: number;
  limit?: number;
  search?: string;
  state?: string;
  state_id?: string;
  visibility?: string;
  tag_type?: string;
  user_id?: string;
  activity_filter?: "7_days" | "30_days" | "90_days" | "last_year" | string;
  start_date?: string;
  end_date?: string;
}

export interface TopTagTypeBreakdown {
  name: string;
  count: number;
  percentage: number;
}

export interface TopTagTypesData {
  total_tag_entries: number;
  breakdown: TopTagTypeBreakdown[];
}

export interface AdminPinsResponse {
  message: string;
  data: {
    summary: AdminPinSummary;
    activity_overview: ActivityOverviewPoint[] | ActivityOverviewObject;
    top_states_by_pins: TopStateByPins[];
    top_tag_types?: TopTagTypesData;
    pins: MapPinItem[];
    pagination: {
      currentPage: number;
      totalPages: number;
      totalItems: number;
      itemsPerPage: number;
      hasNext: boolean;
      hasPrev: boolean;
    };
  };
}

export async function getMapPins(
  paramsOrPage: number | GetAdminPinsParams = 1,
  limit: number = 10,
  search: string = "",
  state?: string,
  visibility?: string,
  tag_type?: string,
  user_id?: string,
  start_date?: string,
  end_date?: string,
  activity_filter?: string,
): Promise<AdminPinsResponse> {
  let paramsObj: GetAdminPinsParams = {};

  if (typeof paramsOrPage === "object" && paramsOrPage !== null) {
    paramsObj = { ...paramsOrPage };
  } else {
    paramsObj = {
      page: paramsOrPage,
      limit,
      search,
      state,
      visibility,
      tag_type,
      user_id,
      start_date,
      end_date,
      activity_filter,
    };
  }

  const params = new URLSearchParams();
  if (paramsObj.page) params.append("page", String(paramsObj.page));
  if (paramsObj.limit) params.append("limit", String(paramsObj.limit));
  if (paramsObj.search && paramsObj.search.trim())
    params.append("search", sanitizeSearchQuery(paramsObj.search));
  if (paramsObj.state && paramsObj.state !== "all")
    params.append("state", paramsObj.state);
  if (paramsObj.state_id && paramsObj.state_id !== "all")
    params.append("state_id", paramsObj.state_id);
  if (paramsObj.visibility && paramsObj.visibility !== "all")
    params.append("visibility", paramsObj.visibility);
  if (paramsObj.tag_type && paramsObj.tag_type !== "all")
    params.append("tag_type", paramsObj.tag_type);
  if (paramsObj.user_id && paramsObj.user_id !== "all")
    params.append("user_id", paramsObj.user_id);
  if (paramsObj.activity_filter && paramsObj.activity_filter !== "all")
    params.append("activity_filter", paramsObj.activity_filter);
  if (paramsObj.start_date) params.append("start_date", paramsObj.start_date);
  if (paramsObj.end_date) params.append("end_date", paramsObj.end_date);

  return await fetchApi<AdminPinsResponse>(`/admin/pins?${params.toString()}`);
}

export async function getMapPinTags(): Promise<any> {
  try {
    return await fetchApi("/map/tags");
  } catch {
    return await fetchApi("/map/pin-tags");
  }
}

export async function getMapPinById(id: string): Promise<any> {
  return await fetchApi(`/map/pins?id=${id}`);
}

export interface UpdateMapPinPayload {
  latitude: number | string;
  longitude: number | string;
  description?: string;
  visibility?: "public" | "private" | string;
  tags?: string[];
}

export async function updateMapPin(
  id: string,
  payload: UpdateMapPinPayload,
): Promise<any> {
  return await fetchApi(`/admin/pins/${id}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export async function deleteMapPin(id: string): Promise<any> {
  return await fetchApi(`/admin/pins/${id}`, {
    method: "DELETE",
  });
}

/* =========================================================================
   SPONSORS API
   ========================================================================= */

export interface SponsorItem {
  id?: string;
  sponsor_id?: string;
  sponsor_name: string;
  image?: string | null;
  link?: string;
  description?: string;
  email_address?: string;
  company_discount?: string;
  status?: string;
  created_at?: string;
  updated_at?: string;
  [key: string]: any;
}

export async function getSponsors(
  page: number = 1,
  limit: number = 10,
  search: string = "",
  status?: string,
): Promise<any> {
  const params = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });
  if (search && search.trim())
    params.append("search", sanitizeSearchQuery(search));
  if (status && status !== "all") params.append("status", status);
  return await fetchApi(`/sponsors?${params.toString()}`);
}

export async function getSponsorById(id: string): Promise<any> {
  return await fetchApi(`/sponsors/${id}`);
}

export async function createSponsor(data: any): Promise<any> {
  const isFormData = data instanceof FormData;
  return await fetchApi("/sponsors", {
    method: "POST",
    body: isFormData ? data : JSON.stringify(data),
  });
}

export async function updateSponsor(id: string, data: any): Promise<any> {
  const isFormData = data instanceof FormData;
  return await fetchApi(`/sponsors/${id}`, {
    method: "PUT",
    body: isFormData ? data : JSON.stringify(data),
  });
}

export async function updateSponsorStatus(
  id: string,
  status: string,
): Promise<any> {
  return await fetchApi(`/sponsors/${id}/status`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ status }),
  });
}

export async function deleteSponsor(id: string): Promise<any> {
  return await fetchApi(`/sponsors/${id}`, {
    method: "DELETE",
  });
}

/* =========================================================================
   DASHBOARD OVERVIEW API
   ========================================================================= */

export interface MetricGraphPoint {
  week: string;
  value: number;
}

export interface DashboardMetric {
  count: number;
  weekly_change: number;
  trend: "up" | "down" | "flat" | string;
  formatted_text: string;
  graph_data: MetricGraphPoint[];
}

export interface MembershipBreakdown {
  level: string;
  name: string;
  count: number;
  percentage: number;
}

export interface MembershipConversion {
  period: string;
  total_users: number;
  breakdown: MembershipBreakdown[];
}

export interface StateUserStat {
  state: string;
  count: number;
}

export interface UsersByState {
  limit: string;
  data: StateUserStat[];
}

export interface DashboardOverviewData {
  total_users: DashboardMetric;
  active_users: DashboardMetric;
  free_members: DashboardMetric;
  basic_members: DashboardMetric;
  premium_members: DashboardMetric;
  expiring_expired_members: DashboardMetric;
  licenses_uploaded: DashboardMetric;
  revenue_this_month: DashboardMetric;
  membership_conversion: MembershipConversion;
  users_by_state: UsersByState;
}

export interface DashboardOverviewResponse {
  message: string;
  data: DashboardOverviewData;
}

export async function getDashboardOverview(
  period: string = "",
  stateLimit: string = "top10",
  startDate?: string,
  endDate?: string,
): Promise<DashboardOverviewResponse> {
  const params = new URLSearchParams();
  if (startDate) params.append("start_date", startDate);
  if (endDate) params.append("end_date", endDate);
  if (!startDate && !endDate && period) params.append("period", period);
  if (stateLimit) params.append("state_limit", stateLimit);
  return await fetchApi(`/admin/dashboard/overview?${params.toString()}`);
}

/* =========================================================================
   ADMIN LICENSES API
   ========================================================================= */

export interface LicenseUser {
  id: string;
  first_name?: string | null;
  last_name?: string | null;
  display_name?: string | null;
  email: string;
  username?: string | null;
  profile_picture?: string | null;
}

export interface LicenseState {
  state_id: string;
  state_code: string;
  state_name: string;
  state_flag_image?: string | null;
}

export interface AdminLicenseItem {
  id: string;
  license_number: string;
  license_type: string;
  license_type_id?: string | null;
  license_type_name?: string | null;
  license_category_id?: string | null;
  license_category?: string | { id?: string; name?: string } | null;
  license_category_name?: string | null;
  category?: string | { id?: string; name?: string } | null;
  valid_from?: string | null;
  valid_to?: string | null;
  document_url?: string | null;
  front_photo_url?: string | null;
  back_photo_url?: string | null;
  status?: string | null;
  created_at: string;
  updated_at: string;
  user?: LicenseUser | null;
  state?: LicenseState | null;
}

export interface AdminLicensesPagination {
  currentPage: number;
  totalPages: number;
  totalItems: number;
  itemsPerPage?: number;
  limit?: number;
  hasNext?: boolean;
  hasPrev?: boolean;
}

export interface AdminLicensesSummaryMetric {
  count: number;
  weekly_change?: number;
  trend?: string;
  formatted_text?: string;
}

export interface AdminLicensesData {
  total_licenses?: AdminLicensesSummaryMetric;
  approved_licenses?: AdminLicensesSummaryMetric;
  pending_licenses?: AdminLicensesSummaryMetric;
  rejected_licenses?: AdminLicensesSummaryMetric;
  resubmission_licenses?: AdminLicensesSummaryMetric;
  licenses: AdminLicenseItem[];
  pagination: AdminLicensesPagination;
}

export interface AdminLicensesResponse {
  message: string;
  data: AdminLicensesData;
}

export interface AdminLicensesFilterParams {
  state_id?: string;
  license_type?: string;
  license_type_id?: string;
  license_category_id?: string;
  upload_date?: string;
  start_date?: string;
  end_date?: string;
  status?: string;
  search?: string;
  page?: number;
  limit?: number;
}

export async function getAdminLicenses(
  params: AdminLicensesFilterParams = {},
): Promise<AdminLicensesResponse> {
  const query = new URLSearchParams();
  if (params.page) query.append("page", String(params.page));
  if (params.limit) query.append("limit", String(params.limit));
  if (params.state_id && params.state_id !== "all")
    query.append("state_id", params.state_id);
  if (params.license_type_id && params.license_type_id !== "all")
    query.append("license_type_id", params.license_type_id);
  if (params.license_category_id && params.license_category_id !== "all")
    query.append("license_category_id", params.license_category_id);
  if (params.license_type && params.license_type !== "all")
    query.append("license_type", params.license_type.toLowerCase());
  if (params.upload_date && params.upload_date !== "")
    query.append("upload_date", params.upload_date);
  if (params.start_date) query.append("start_date", params.start_date);
  if (params.end_date) query.append("end_date", params.end_date);
  if (params.status && params.status !== "all" && params.status !== "")
    query.append("status", params.status);
  if (params.search && params.search.trim())
    query.append("search", params.search.trim());

  return await fetchApi<AdminLicensesResponse>(
    `/admin/licenses?${query.toString()}`,
  );
}

/* -------------------------------------------------------------------------- */
/* Revenue Overview API Types & Service                                       */
/* -------------------------------------------------------------------------- */

export interface RevenueSummaryCardMetric {
  count?: number;
  change_vs_prev_period?: number;
  trend?: "up" | "down" | string;
  formatted_text?: string;
}

export interface RevenueConversionRateMetric {
  rate_percentage?: number;
  paid_users?: number;
  total_users?: number;
  trend?: "up" | "down" | string;
  formatted_text?: string;
}

export interface RevenueSummaryCards {
  subscription_revenue?: RevenueSummaryCardMetric;
  monthly_revenue?: RevenueSummaryCardMetric;
  conversion_rate?: RevenueConversionRateMetric;
  [key: string]: any;
}

export interface RevenuePlanBreakdownItem {
  name: string;
  user_count: number;
  percentage: number;
}

export interface RevenueByPlanData {
  total_active_users: number;
  breakdown: RevenuePlanBreakdownItem[];
}

export interface RevenueByMonthItem {
  month: string;
  revenue: number;
}

export interface RevenueTopPerformingPlan {
  plan_name: string;
  total_revenue: number;
  percentage_of_total: number;
  formatted_text?: string;
}

export interface RevenueHighestRevenueDay {
  date: string;
  total_revenue: number;
  formatted_text?: string;
}

export interface RevenueTransactionUser {
  id?: string;
  first_name?: string;
  last_name?: string;
  email?: string;
}

export interface RevenueTransactionItem {
  id: string;
  date: string;
  revenue_type?: string;
  plan_name?: string;
  amount: number;
  currency?: string;
  payment_method?: string;
  status: string;
  user_display_name: string;
  user_email: string;
  user?: RevenueTransactionUser;
}

export interface RevenueTransactionsPagination {
  currentPage: number;
  totalPages: number;
  totalItems: number;
  itemsPerPage?: number;
  hasNext?: boolean;
  hasPrev?: boolean;
}

export interface RevenueTransactionsData {
  data: RevenueTransactionItem[];
  pagination?: RevenueTransactionsPagination;
}

export interface RevenueTimelineItem {
  month?: string;
  date?: string;
  label?: string;
  name?: string;
  period?: string;
  revenue?: number;
  amount?: number;
  total?: number;
  [key: string]: any;
}

export interface RevenueOverviewData {
  summary_cards?: RevenueSummaryCards;
  revenue_by_plan?: RevenueByPlanData;
  revenue_by_month?: RevenueByMonthItem[];
  revenue_timeline?: (RevenueByMonthItem | RevenueTimelineItem)[];
  top_performing_plan?: RevenueTopPerformingPlan;
  highest_revenue_day?: RevenueHighestRevenueDay;
  transactions?: RevenueTransactionsData;
  [key: string]: any;
}

export interface RevenueOverviewResponse {
  message: string;
  data: RevenueOverviewData;
}

export interface RevenueOverviewParams {
  page?: number;
  limit?: number;
  period?: string;
  start_date?: string;
  end_date?: string;
  plan?: string;
  payment_type?: string;
  search?: string;
  revenue_type?: string;
}

export interface PaymentMethodsResponse {
  message: string;
  data: string[];
}

export async function getPaymentMethods(): Promise<PaymentMethodsResponse> {
  return await fetchApi<PaymentMethodsResponse>(
    "/admin/revenue/payment-methods",
  );
}

export async function getRevenueOverview(
  params: RevenueOverviewParams = {},
): Promise<RevenueOverviewResponse> {
  const query = new URLSearchParams();
  if (params.page) query.append("page", String(params.page));
  if (params.limit) query.append("limit", String(params.limit));
  if (params.period) query.append("period", params.period);
  if (params.start_date) query.append("start_date", params.start_date);
  if (params.end_date) query.append("end_date", params.end_date);
  if (params.plan) query.append("plan", params.plan);
  if (params.payment_type) query.append("payment_type", params.payment_type);
  if (params.search && params.search.trim()) {
    query.append("search", params.search.trim());
  }
  if (params.revenue_type) query.append("revenue_type", params.revenue_type);

  const qs = query.toString();

  return await fetchApi<RevenueOverviewResponse>(
    `/admin/revenue/overview${qs ? `?${qs}` : ""}`,
  );
}

/* =========================================================================
   NOTIFICATIONS API
   ========================================================================= */

export type NotificationVisualType =
  | "info"
  | "error"
  | "congratulation"
  | "warning"
  | "offer";
export type NotificationTargetAudience =
  | "all_users"
  | "premium"
  | "state_wise"
  | "admin";
export type NotificationDateRange =
  | "last_7_days"
  | "last_30_days"
  | "last_90_days";
export type NotificationSendType = "both" | "push" | "email";
export type NotificationStatus = "sent" | "draft";

export interface NotificationPerformanceOverview {
  total_opened: number;
  total_opened_percentage: string;
  total_clicked: number;
  total_clicked_percentage: string;
  total_unopened: number;
  total_unopened_percentage: string;
  bounced: number;
}

export interface NotificationStats {
  total_sent: number;
  total_reach: number;
  avg_open_rate: string;
  avg_click_rate: string;
  performance_overview?: NotificationPerformanceOverview;
}

export interface NotificationPagination {
  total_items: number;
  current_page: number;
  per_page: number;
  total_pages: number;
}

export interface NotificationItem {
  id: string;
  user_id?: string;
  title: string;
  message: string;
  type: NotificationVisualType;
  target_audience: NotificationTargetAudience;
  send_type?: NotificationSendType;
  status?: string;
  target_state_id?: string | null;
  state_id?: string | null;
  is_read?: boolean;
  is_deleted?: boolean;
  created_at: string;
  updated_at?: string;
  open_rate?: string;
  open_rate_number?: number;
  user?: {
    id?: string;
    first_name?: string;
    last_name?: string;
    email?: string;
  };
  targetState?: {
    state_id?: string;
    state_name?: string;
    state_code?: string;
  } | null;
}

export interface NotificationsResponse {
  stats: NotificationStats;
  pagination: NotificationPagination;
  data: NotificationItem[];
}

export interface NotificationFilters {
  target_audience?: string;
  type?: string;
  send_type?: string;
  status?: string;
  date_range?: string;
  start_date?: string;
  end_date?: string;
  state_id?: string;
  search?: string;
  page?: number;
  limit?: number;
}

export interface CreateNotificationPayload {
  title: string;
  message: string;
  type: NotificationVisualType;
  target_audience: NotificationTargetAudience;
  send_type?: NotificationSendType;
  status?: NotificationStatus;
  state_id?: string;
}

export interface UpdateNotificationPayload {
  title?: string;
  message?: string;
  type?: NotificationVisualType;
  target_audience?: NotificationTargetAudience;
  send_type?: NotificationSendType;
  status?: NotificationStatus;
  state_id?: string;
}

export async function getAdminNotifications(
  filters: NotificationFilters = {},
): Promise<NotificationsResponse> {
  const query = new URLSearchParams();
  if (filters.page) query.append("page", String(filters.page));
  if (filters.limit) query.append("limit", String(filters.limit));
  if (filters.target_audience && filters.target_audience !== "all") {
    query.append("target_audience", filters.target_audience);
  }
  if (filters.type && filters.type !== "all") {
    query.append("type", filters.type);
  }
  if (filters.send_type && filters.send_type !== "all") {
    query.append("send_type", filters.send_type);
  }
  if (filters.status && filters.status !== "all") {
    query.append("status", filters.status);
  }
  if (filters.date_range && filters.date_range !== "all") {
    query.append("date_range", filters.date_range);
  }
  if (filters.start_date) {
    query.append("start_date", filters.start_date);
  }
  if (filters.end_date) {
    query.append("end_date", filters.end_date);
  }
  if (filters.state_id && filters.state_id !== "all") {
    query.append("state_id", filters.state_id);
  }
  if (filters.search && filters.search.trim()) {
    query.append("search", filters.search.trim());
  }

  const qs = query.toString();
  return await fetchApi<NotificationsResponse>(
    `/notifications${qs ? `?${qs}` : ""}`,
  );
}

export async function createNotification(
  payload: CreateNotificationPayload,
): Promise<{ message: string; count?: number; data?: any }> {
  return await fetchApi("/notifications", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateNotification(
  id: string,
  payload: UpdateNotificationPayload,
): Promise<any> {
  return await fetchApi(`/notifications/${id}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export async function deleteNotification(id: string): Promise<any> {
  return await fetchApi(`/notifications/${id}`, {
    method: "DELETE",
  });
}

/* =========================================================================
   ADMIN GLOBAL SEARCH API
   ========================================================================= */

export interface AdminSearchResultItem {
  id: string;
  type: string;
  title: string;
  subtitle?: string;
  badge?: string;
  route: string;
  metadata?: Record<string, any>;
}

export interface AdminSearchGroup {
  type: string;
  label: string;
  total: number;
  results: AdminSearchResultItem[];
}

export interface AdminSearchResponse {
  message?: string;
  data?: {
    query: string;
    total: number;
    groups: AdminSearchGroup[];
  };
}

export async function adminGlobalSearch(
  query: string,
  limit: number = 4,
  type?: string,
): Promise<AdminSearchResponse> {
  const params = new URLSearchParams({
    search: query.trim(),
    limit: String(limit),
  });
  if (type) params.append("type", type);
  return await fetchApi<AdminSearchResponse>(
    `/admin/search?${params.toString()}`,
  );
}

/* =========================================================================
   ADMIN REPORTS API
   ========================================================================= */

export type ReportType = "users" | "memberships" | "licenses" | "sponsors";

export interface ReportPagination {
  page: number;
  limit: number;
  total_records: number;
  total_pages: number;
  has_next_page?: boolean;
  has_prev_page?: boolean;
}

export interface UserReportItem {
  user_id: string;
  first_name: string | null;
  last_name: string | null;
  display_name: string | null;
  email: string;
  username: string;
  role: string;
  phone: string | null;
  state_id: string | null;
  state: string | null;
  state_code: string | null;
  city: string | null;
  status: string;
  is_hunter: boolean;
  is_fisherman: boolean;
  has_membership: boolean;
  membership_level: string;
  joined_date: string;
  last_activity_at: string | null;
}

export interface MembershipReportItem {
  user_membership_id: string;
  user_id: string;
  user_name: string;
  email: string;
  membership_name: string;
  membership_level: string;
  billing_cycle: string;
  status: string;
  monthly_price: number;
  yearly_price: number;
  start_date: string;
  end_date: string | null;
  has_saved_card: boolean;
  trial_start_date: string | null;
  trial_end_date: string | null;
  is_trial_expired: boolean;
  created_at: string;
}

export interface LicenseReportItem {
  license_id: string;
  user_name: string;
  email: string;
  license_number: string;
  license_type: string;
  state_id: string | null;
  state_name: string | null;
  state_code: string | null;
  valid_from: string | null;
  expiry_date: string;
  status: string;
  upload_date: string;
  user_membership: string;
}

export interface SponsorReportItem {
  sponsor_id: string;
  sponsor_name: string;
  company_email: string;
  company_discount: string | null;
  website_link: string | null;
  status: string;
  user_id: string | null;
  user_name: string | null;
  user_email: string | null;
  user_membership_level: string;
  is_sponsorship_free_with_plan: boolean;
  created_at: string;
}

export interface MembershipsReportSummary {
  total_records?: number;
  active_subscribers?: number;
  basic_monthly?: number;
  basic_annual?: number;
  premium_monthly?: number;
  premium_annual?: number;
  monthly_recurring_revenue?: number;
  annual_recurring_revenue?: number;
  churn_count?: number;
  churn_rate_percentage?: number;
  active_trials?: number;
}

export interface SponsorsReportSummary {
  total_sponsors?: number;
  pending_sponsors?: number;
  approved_sponsors?: number;
  sponsors_from_premium?: number;
  sponsors_from_basic?: number;
  sponsors_from_free?: number;
}

export interface AdminReportFilterParams {
  report_type: ReportType;
  period?: "all" | "7d" | "15d" | "30d" | "1y" | "custom" | string;
  start_date?: string;
  end_date?: string;
  page?: number;
  limit?: number;
  search?: string;
  status?: string;
  role?: string;
  plan_level?: string;
  billing_cycle?: string;
  license_type?: string;
  state_id?: string;
}

export interface AdminReportResponse<T = any> {
  message?: string;
  data?:
    | {
        records?: T[];
        items?: T[];
        data?: T[];
        users?: T[];
        memberships?: T[];
        licenses?: T[];
        sponsors?: T[];
        summary?: MembershipsReportSummary | SponsorsReportSummary | any;
        pagination?: ReportPagination;
        total?: number;
        page?: number;
        limit?: number;
        total_pages?: number;
        [key: string]: any;
      }
    | T[];
  pagination?: ReportPagination;
  summary?: any;
  [key: string]: any;
}

export async function getAdminReports<T = any>(
  params: AdminReportFilterParams,
): Promise<AdminReportResponse<T>> {
  const query = new URLSearchParams();
  query.append("report_type", params.report_type);

  if (params.period && params.period !== "all")
    query.append("period", params.period);
  if (params.start_date) query.append("start_date", params.start_date);
  if (params.end_date) query.append("end_date", params.end_date);
  if (params.page !== undefined && params.page !== null)
    query.append("page", String(params.page));
  if (params.limit !== undefined && params.limit !== null)
    query.append("limit", String(params.limit));
  if (params.search && params.search.trim())
    query.append("search", params.search.trim());
  if (params.status && params.status !== "all" && params.status !== "")
    query.append("status", params.status);
  if (params.role && params.role !== "all" && params.role !== "")
    query.append("role", params.role);
  if (
    params.plan_level &&
    params.plan_level !== "all" &&
    params.plan_level !== ""
  )
    query.append("plan_level", params.plan_level);
  if (
    params.billing_cycle &&
    params.billing_cycle !== "all" &&
    params.billing_cycle !== ""
  )
    query.append("billing_cycle", params.billing_cycle);
  if (
    params.license_type &&
    params.license_type !== "all" &&
    params.license_type !== ""
  )
    query.append("license_type", params.license_type);
  if (params.state_id && params.state_id !== "all" && params.state_id !== "")
    query.append("state_id", params.state_id);

  // console.log("/admin/reports?" + query.toString());

  return await fetchApi<AdminReportResponse<T>>(
    `/admin/reports?${query.toString()}`,
  );
}
