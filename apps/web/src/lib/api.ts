export interface FieldIssue {
  field: string;
  message: string;
}

export class ApiError extends Error {
  status: number;
  fieldIssues: FieldIssue[];

  constructor(status: number, message: string, fieldIssues: FieldIssue[] = []) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.fieldIssues = fieldIssues;
  }
}

let slowTimer: ReturnType<typeof setTimeout> | null = null;
let slowCallback: ((waking: boolean) => void) | null = null;
let inFlightCount = 0;

export function registerWakingListener(cb: ((waking: boolean) => void) | null) {
  slowCallback = cb;
}

function beginRequest() {
  inFlightCount += 1;
  if (inFlightCount === 1 && !slowTimer) {
    slowTimer = setTimeout(() => {
      slowCallback?.(true);
    }, 3000);
  }
}

function endRequest() {
  inFlightCount = Math.max(0, inFlightCount - 1);
  if (inFlightCount === 0) {
    if (slowTimer) {
      clearTimeout(slowTimer);
      slowTimer = null;
    }
    slowCallback?.(false);
  }
}

function parseDetail(body: unknown, fallback: string): { message: string; issues: FieldIssue[] } {
  if (!body || typeof body !== "object") return { message: fallback, issues: [] };
  const detail = (body as { detail?: unknown }).detail;
  if (typeof detail === "string") return { message: detail, issues: [] };
  if (Array.isArray(detail)) {
    const issues: FieldIssue[] = [];
    for (const item of detail) {
      if (item && typeof item === "object") {
        const loc = Array.isArray((item as { loc?: unknown }).loc)
          ? (item as { loc: unknown[] }).loc
          : [];
        const field = String(loc[loc.length - 1] ?? "form");
        const msg = String((item as { msg?: unknown }).msg ?? "Invalid value");
        issues.push({ field, message: msg });
      }
    }
    return {
      message: issues[0]?.message || fallback,
      issues,
    };
  }
  return { message: fallback, issues: [] };
}

export async function apiRequest<T>(
  path: string,
  options: {
    method?: "GET" | "POST" | "PATCH" | "DELETE";
    body?: unknown;
    csrf?: string;
    timeoutMs?: number;
  } = {},
): Promise<T> {
  const { method = "GET", body, csrf, timeoutMs = 45000 } = options;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  beginRequest();
  try {
    const headers: Record<string, string> = {};
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (csrf && method !== "GET") headers["X-CSRF-Token"] = csrf;
    const response = await fetch(path, {
      method,
      credentials: "same-origin",
      cache: "no-store",
      redirect: "error",
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    const text = await response.text();
    let parsed: unknown = null;
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = null;
      }
    }
    if (!response.ok) {
      const { message, issues } = parseDetail(parsed, `HTTP ${response.status}`);
      throw new ApiError(response.status, message, issues);
    }
    return parsed as T;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new ApiError(504, "Request timed out. The research API may still be waking up.");
    }
    throw new ApiError(0, "Unable to reach the research API.");
  } finally {
    clearTimeout(timer);
    endRequest();
  }
}
