import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useSyncExternalStore,
  type AnchorHTMLAttributes,
  type ComponentType,
  type ReactNode,
} from "react";

/**
 * Tiny hash router (works from a static single-file build, no server rewrites needed).
 * Replaces next/link, next/navigation and next/dynamic from the original Next.js app.
 */

function subscribe(cb: () => void) {
  window.addEventListener("hashchange", cb);
  return () => window.removeEventListener("hashchange", cb);
}

export function currentPath(): string {
  const h = window.location.hash.replace(/^#/, "");
  const p = h.startsWith("/") ? h : "/";
  return p || "/";
}

export function usePath(): string {
  return useSyncExternalStore(subscribe, currentPath, () => "/");
}

export function navigate(to: string) {
  const next = `#${to.startsWith("/") ? to : `/${to}`}`;
  if (window.location.hash === next) return;
  window.location.hash = next;
}

export function useRouter() {
  const push = useCallback((to: string) => navigate(to), []);
  return useMemo(() => ({ push }), [push]);
}

export function Link({
  href,
  children,
  ...rest
}: { href: string; children: ReactNode } & AnchorHTMLAttributes<HTMLAnchorElement>) {
  return (
    <a href={`#${href}`} {...rest}>
      {children}
    </a>
  );
}

/** Scroll to top whenever the route changes. */
export function useScrollTopOnRoute(path: string) {
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [path]);
}

/** next/dynamic replacement (client only). */
export function dynamic<P extends object>(
  loader: () => Promise<{ default: ComponentType<P> }>,
  _opts?: { ssr?: boolean },
) {
  void _opts;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const Lazy = lazy(loader) as unknown as ComponentType<any>;
  return function DynamicComponent(props: P) {
    return (
      <Suspense fallback={null}>
        <Lazy {...props} />
      </Suspense>
    );
  };
}
