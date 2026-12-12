/**
 * Page / scene loading indicator: a thin, quiet progress ring on the site's background colour. No wording on screen
 * (the label is exposed to assistive technology only), no decoration, one slow animation.
 *
 * `delay` postpones the indicator so that fast loads (cached chunks, warm 3D scene) never flash it at all.
 */
let sceneWarm = false;

/** The 3D scene has been shown once in this tab: later visits (page navigation) must not show the loading screen again. */
export function markSceneWarm() {
  sceneWarm = true;
}
export function isSceneWarm() {
  return sceneWarm;
}

export function Loader({ label = "Loading", fading = false, delay = 0 }: { label?: string; fading?: boolean; delay?: number }) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy={!fading}
      className={`pointer-events-none absolute inset-0 z-30 grid place-items-center bg-ink transition-opacity duration-500 ${fading ? "opacity-0" : "opacity-100"}`}
    >
      <div className="loader-wrap" style={delay ? { animationDelay: `${delay}ms` } : undefined}>
        <span className="loader-ring" aria-hidden />
        <span className="sr-only">{label}</span>
      </div>
    </div>
  );
}
