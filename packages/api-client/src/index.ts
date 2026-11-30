import type { ApiResult } from "@around-you/shared-types";

/**
 * Typed client used by mobile and web. Handles access-token refresh with
 * single-flight so parallel 401s trigger only one refresh.
 */
export interface TokenStore {
  getAccess(): Promise<string | null>;
  getRefresh(): Promise<string | null>;
  set(tokens: { accessToken: string; refreshToken: string }): Promise<void>;
  clear(): Promise<void>;
}

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

export class AroundYouClient {
  private refreshing: Promise<boolean> | null = null;
  constructor(
    private baseUrl: string,
    private tokens: TokenStore,
    private fetchImpl: typeof fetch = (...a) => fetch(...a),
    private onSignedOut: () => void = () => {},
  ) {}

  private async raw(path: string, init: RequestInit, auth: boolean): Promise<Response> {
    const headers = new Headers(init.headers);
    if (init.body && !headers.has("content-type")) headers.set("content-type", "application/json");
    if (auth) {
      const t = await this.tokens.getAccess();
      if (t) headers.set("authorization", `Bearer ${t}`);
    }
    return this.fetchImpl(`${this.baseUrl}${path}`, { ...init, headers });
  }

  private refresh(): Promise<boolean> {
    this.refreshing ??= (async () => {
      try {
        const rt = await this.tokens.getRefresh();
        if (!rt) return false;
        const res = await this.raw("/api/auth/refresh", { method: "POST", body: JSON.stringify({ refreshToken: rt }) }, false);
        if (!res.ok) {
          await this.tokens.clear();
          this.onSignedOut();
          return false;
        }
        const j = (await res.json()) as ApiResult<{ accessToken: string; refreshToken: string }>;
        if (!j.ok) return false;
        await this.tokens.set(j.data);
        return true;
      } finally {
        setTimeout(() => (this.refreshing = null), 0);
      }
    })();
    return this.refreshing;
  }

  async request<T>(path: string, init: RequestInit = {}, auth = true): Promise<T> {
    let res = await this.raw(path, init, auth);
    if (res.status === 401 && auth && (await this.refresh())) res = await this.raw(path, init, auth);
    const json = (await res.json().catch(() => ({ ok: false, error: { code: "bad_json", message: "Invalid server response" } }))) as ApiResult<T>;
    if (!json.ok) throw new ApiError(res.status, json.error.code, json.error.message);
    return json.data;
  }

  get = <T>(p: string) => this.request<T>(p);
  post = <T>(p: string, body?: unknown, auth = true) => this.request<T>(p, { method: "POST", body: body === undefined ? undefined : JSON.stringify(body) }, auth);
  put = <T>(p: string, body: unknown) => this.request<T>(p, { method: "PUT", body: JSON.stringify(body) });
  patch = <T>(p: string, body: unknown) => this.request<T>(p, { method: "PATCH", body: JSON.stringify(body) });
  del = <T>(p: string) => this.request<T>(p, { method: "DELETE" });
}

export function memoryTokenStore(): TokenStore {
  let a: string | null = null, r: string | null = null;
  return { getAccess: async () => a, getRefresh: async () => r, set: async (t) => { a = t.accessToken; r = t.refreshToken; }, clear: async () => { a = r = null; } };
}
