/** Ergebnis eines API-Aufrufs; status 0 = Netzwerkfehler. */
export type ApiResult<T = Record<string, unknown>> = { status: number; data: T };

export async function post<T = Record<string, unknown>>(
  path: string,
  body?: unknown,
  csrf?: string,
  method = "POST",
  extra: { headers?: Record<string, string>; signal?: AbortSignal } = {},
): Promise<ApiResult<T>> {
  try {
    const res = await fetch(path, {
      method,
      credentials: "same-origin",
      headers: {
        "content-type": "application/json",
        ...(csrf ? { "x-csrf-token": csrf } : {}),
        ...extra.headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: extra.signal,
    });
    const data = (await res.json().catch(() => ({}))) as T;
    return { status: res.status, data };
  } catch {
    return { status: 0, data: {} as T };
  }
}

export const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
