/**
 * Tiny fetch bridge. It only decides whether a request is an `/api/...` call; the actual (zod-powered) mock
 * server is imported on first use, in parallel with the 3D chunks, instead of blocking the first paint.
 */
let installed = false;
let impl: Promise<typeof import("./mockServer")> | null = null;

export function loadMockServer() {
  return (impl ??= import("./mockServer"));
}

export function installMockApi() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  const realFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    let path: string;
    try {
      path = new URL(raw, window.location.href).pathname;
      if (!raw.startsWith("/api/") && !path.includes("/api/")) return realFetch(input, init);
      path = path.slice(path.indexOf("/api/"));
    } catch {
      return realFetch(input, init);
    }
    const mod = await loadMockServer();
    return mod.mockFetch(input, init, path);
  };
  // start fetching the mock server right away so the first /api/seats call does not wait for it
  void loadMockServer();
}
