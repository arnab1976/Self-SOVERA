// Thin API client. All calls go to /api (proxied to the gateway in dev, via nginx in Docker).
export const API = (import.meta as any).env?.VITE_API_BASE ?? "/api";

let token: string | null = localStorage.getItem("sovera_token");
export const setToken = (t: string | null) => {
  token = t;
  if (t) localStorage.setItem("sovera_token", t);
  else localStorage.removeItem("sovera_token");
};

export class ApiError extends Error {
  constructor(public status: number, public body: any) {
    super(typeof body?.detail === "string" ? body.detail : body?.error?.message ?? `HTTP ${status}`);
  }
}

export async function api<T = any>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(API + path, {
    ...init,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(init.headers || {}) },
  });
  const text = await res.text();
  const body = text ? (() => { try { return JSON.parse(text); } catch { return text; } })() : null;
  if (!res.ok) throw new ApiError(res.status, body);
  return body as T;
}

export const post = <T = any>(p: string, b?: any) => api<T>(p, { method: "POST", body: b ? JSON.stringify(b) : undefined });
export const patch = <T = any>(p: string, b: any) => api<T>(p, { method: "PATCH", body: JSON.stringify(b) });
export const put = <T = any>(p: string, b: any) => api<T>(p, { method: "PUT", body: JSON.stringify(b) });

/** Download a file from an authenticated endpoint. */
export async function download(path: string, filename: string) {
  const res = await fetch(API + path, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!res.ok) throw new ApiError(res.status, await res.text());
  const url = URL.createObjectURL(await res.blob());
  const a = Object.assign(document.createElement("a"), { href: url, download: filename });
  document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
}

/** POST and read an OpenAI-style SSE stream. Non-stream (error) JSON responses are surfaced via onJson. */
export async function streamChat(path: string, body: any, on: { onDelta: (t: string) => void; onJson: (o: any) => void }) {
  const res = await fetch(API + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  if (!res.headers.get("content-type")?.includes("text/event-stream")) {
    on.onJson({ status: res.status, ...(await res.json()) });
    return;
  }
  const reader = res.body!.getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf("\n\n")) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 2);
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (data === "[DONE]") return;
      const obj = JSON.parse(data);
      if (obj.choices) on.onDelta(obj.choices[0]?.delta?.content ?? "");
      else on.onJson({ status: obj.error ? 503 : 200, ...obj });
    }
  }
}

export const LEVELS = ["PUBLIC", "INTERNAL", "CONFIDENTIAL", "RESTRICTED"] as const;
export const inr = (v: number) => "₹" + (v ?? 0).toLocaleString("en-IN", { maximumFractionDigits: v < 100 ? 2 : 0 });
export const fmt = (n: number) => (n >= 1e6 ? (n / 1e6).toFixed(2) + "M" : n >= 1e3 ? (n / 1e3).toFixed(1) + "K" : String(Math.round(n ?? 0)));
export const time = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { hour12: false });
