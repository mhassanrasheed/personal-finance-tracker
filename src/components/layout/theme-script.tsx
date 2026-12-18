import Script from "next/script";

/**
 * Runs before paint so the page never flashes the wrong theme.
 * Preference: saved choice in localStorage, otherwise the OS setting.
 *
 * Uses next/script with `beforeInteractive` so Next.js injects it into the
 * server HTML. A plain <script> element in a React component triggers a
 * "script tag while rendering" error in React 19 whenever the layout
 * renders on the client.
 */
const script = `(() => {
  try {
    const saved = localStorage.getItem("theme");
    const dark = saved ? saved === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
    document.documentElement.classList.toggle("dark", dark);
  } catch {}
})();`;

export function ThemeScript() {
  return <Script id="theme-init" strategy="beforeInteractive" dangerouslySetInnerHTML={{ __html: script }} />;
}
