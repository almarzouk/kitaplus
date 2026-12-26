/** Fehler im Format RFC 9457 (application/problem+json) */
export class ApiError extends Error {
  status: number;
  code: string;
  errors: Record<string, string[]>;
  constructor(p: { status: number; type?: string; title?: string; detail?: string; errors?: Record<string, string[]> }) {
    super(p.detail || p.title || `HTTP ${p.status}`);
    this.status = p.status;
    this.code = p.type ? p.type.split("/").pop() ?? "unknown" : "unknown";
    this.errors = p.errors ?? {};
  }
  get demoReadOnly() {
    return this.code === "demo-read-only";
  }
  get forbidden() {
    return this.status === 403 && !this.demoReadOnly;
  }
}

export const API_BASE = "/api/v1";

export type Query = Record<string, string | number | boolean | undefined | null>;

export function withQuery(path: string, q?: Query) {
  if (!q) return path;
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) if (v !== undefined && v !== null && v !== "") sp.set(k, String(v));
  const s = sp.toString();
  return s ? `${path}${path.includes("?") ? "&" : "?"}${s}` : path;
}

function csrfToken() {
  if (typeof document === "undefined") return "";
  const m = document.cookie.match(/(?:^|;\s*)kp_csrf=([^;]+)/);
  return m ? decodeURIComponent(m[1]!) : "";
}

/** Gewählte Einrichtung, wird als X-Facility-Id mitgeschickt (setzt der FacilityProvider). */
let facilityId: number | null = null;
export const setApiFacility = (id: number | null) => {
  facilityId = id;
};

let refreshing: Promise<boolean> | null = null;
function refreshSession() {
  refreshing ??= fetch(`${API_BASE}/auth/refresh`, { method: "POST", credentials: "same-origin" })
    .then((r) => r.ok)
    .catch(() => false)
    .finally(() => setTimeout(() => (refreshing = null), 0));
  return refreshing;
}

export interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  query?: Query;
  idempotencyKey?: string;
  /** Ohne Einrichtungsfilter (z. B. Träger-Übersicht über alle Kitas) */
  allFacilities?: boolean;
}

/**
 * Anfrage an die KitaPlus-API: Anmeldung über httpOnly-Cookies, CSRF-Token im
 * Header für schreibende Anfragen und stiller Refresh bei abgelaufenem Token.
 */
export async function request<T = unknown>(path: string, opts: RequestOptions = {}, retried = false): Promise<T> {
  const method = opts.method ?? "GET";
  const headers: Record<string, string> = { Accept: "application/json" };
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  if (method !== "GET") headers["X-CSRF-Token"] = csrfToken();
  if (opts.idempotencyKey) headers["Idempotency-Key"] = opts.idempotencyKey;
  if (facilityId !== null && !opts.allFacilities && !path.startsWith("/public/") && !path.startsWith("/platform/")) headers["X-Facility-Id"] = String(facilityId);
  const res = await fetch(API_BASE + withQuery(path, opts.query), {
    method,
    headers,
    credentials: "same-origin",
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  if (res.status === 401 && !retried && !path.startsWith("/auth/") && !path.startsWith("/public/")) {
    if (await refreshSession()) return request<T>(path, opts, true);
  }
  if (!res.ok) {
    const p = await res.json().catch(() => ({ status: res.status }));
    throw new ApiError({ ...p, status: res.status });
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

/** Antworten mit Hülle { data } */
export async function api<T = unknown>(path: string, opts: RequestOptions = {}): Promise<T> {
  const r = await request<{ data: T } | undefined>(path, opts);
  return (r as { data: T } | undefined)?.data as T;
}

export interface Page<T> {
  data: T[];
  meta: { total: number; page: number; per_page: number; pages: number };
}

export const page = <T,>(path: string, query?: Query, opts: RequestOptions = {}) => request<Page<T>>(path, { ...opts, query });

export const newIdempotencyKey = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

/** Downloads (PDF, XML, CSV, iCal) laufen direkt über den Browser, Cookies werden mitgeschickt. */
export const fileUrl = (path: string, q?: Query) => API_BASE + withQuery(path, facilityId !== null ? { facility_id: facilityId, ...q } : q);

/** Datei per POST erzeugen und herunterladen (z. B. SEPA-XML), mit CSRF-Token. */
export async function downloadPost(path: string, filename: string) {
  const res = await fetch(API_BASE + path, { method: "POST", credentials: "same-origin", headers: { "X-CSRF-Token": csrfToken(), Accept: "application/xml" } });
  if (!res.ok) {
    const p = await res.json().catch(() => ({ status: res.status }));
    throw new ApiError({ ...p, status: res.status });
  }
  const url = URL.createObjectURL(await res.blob());
  const a = Object.assign(document.createElement("a"), { href: url, download: filename });
  a.click();
  URL.revokeObjectURL(url);
}
