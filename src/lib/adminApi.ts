/** Small fetch helpers for the admin panel. Authentication is the httpOnly session cookie set by /api/admin/login. */
export async function api(path: string, method = "GET", body?: unknown) {
  const r = await fetch(path, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
    credentials: "same-origin",
  });
  let json: { error?: string; [k: string]: unknown } = {};
  try {
    json = await r.json();
  } catch {}
  return { ok: r.ok, status: r.status, json };
}

export function saveTextFile(name: string, text: string, type = "text/plain;charset=utf-8") {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export async function downloadBookingsCsv() {
  const r = await fetch("/api/admin/export", { cache: "no-store", credentials: "same-origin" });
  if (!r.ok) throw new Error("export failed");
  saveTextFile("kuakata-tour-2026-bookings.csv", await r.text(), "text/csv;charset=utf-8");
}
