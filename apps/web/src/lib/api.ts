import { env } from "./env";

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;

  public constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

type RequestOptions = {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
  csrfToken?: string | null | undefined;
};

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const requestInit: RequestInit = {
    method: options.method ?? "GET",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(options.csrfToken ? { "X-CSRF-Token": options.csrfToken } : {}),
    },
  };

  if (options.body !== undefined) {
    requestInit.body = JSON.stringify(options.body);
  }

  const response = await fetch(`${env.apiUrl}${path}`, requestInit);

  if (response.status === 204) {
    return undefined as T;
  }

  const payload = (await response.json()) as
    | { data: T }
    | { error: { code?: string; message?: string; details?: unknown } };

  if (!response.ok) {
    const errorPayload = "error" in payload ? payload.error : undefined;
    throw new ApiError(
      response.status,
      errorPayload?.code ?? "REQUEST_FAILED",
      errorPayload?.message ?? "Request failed",
      errorPayload?.details,
    );
  }

  return (payload as { data: T }).data;
}

export const api = {
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, body?: unknown, csrfToken?: string | null) => request<T>(path, { method: "POST", body, csrfToken }),
  patch: <T>(path: string, body: unknown, csrfToken?: string | null) => request<T>(path, { method: "PATCH", body, csrfToken }),
  delete: <T>(path: string, csrfToken?: string | null) => request<T>(path, { method: "DELETE", csrfToken }),
};
