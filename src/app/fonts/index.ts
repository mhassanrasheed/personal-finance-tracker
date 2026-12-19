import localFont from "next/font/local";

/** IBM Plex, served from this folder so nothing is fetched from outside. Licence: the OFL files beside the fonts. */
export const plexSans = localFont({
  src: "./ibm-plex-sans-latin-wght-normal.woff2",
  weight: "100 700",
  variable: "--font-plex-sans",
  display: "swap",
});

export const plexMono = localFont({
  src: "./ibm-plex-mono-latin-400-normal.woff2",
  weight: "400",
  variable: "--font-plex-mono",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
});
