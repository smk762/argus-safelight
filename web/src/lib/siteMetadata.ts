import type { Metadata } from "next";

import { staticDemo } from "./demo";

const SITE_NAME = "Dragonhound Labs";
// Absolute origin for og:image and the canonical URL (`make pages` sets it for safelight.dragonhound.dev).
// Unset, Next would resolve the image against localhost, so the share image is only emitted when the
// origin is known.
const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL;
const OG_IMAGE = {
  url: "/og.png",
  width: 1200,
  height: 630,
  alt: "Argus Safelight in dark mode: the history of recorded argus-darkroom generations, each row a prompt with its outcome and a shield for the verdict; passed images show as thumbnails and those held for review are pixelated",
};

export const DESCRIPTION = "Guarded image generation with argus-darkroom: the pre-flight verdict, then what each guard said about the output.";
export const DEMO_DESCRIPTION =
  "Argus Safelight, the guarded image generation demo for argus-darkroom: pre-flight verdicts, SingGuard scans with and without the prompt, NudeNet and MiVOLO, replayed from a recording.";

/** The page's own label, then the app's name: "History · Argus Safelight demo". No label: the home page's title. */
export function siteTitle(label?: string): string {
  if (!label) return staticDemo() ? "Argus Safelight demo · Dragonhound Labs" : "Argus Safelight";
  return `${label} · ${staticDemo() ? "Argus Safelight demo" : "Argus Safelight"}`;
}

/**
 * Title, description, canonical and share-card metadata for one page. Next merges `openGraph` and
 * `twitter` shallowly, so a page that only set its title would inherit the layout's og:url ("/").
 * `path` is the page's own path with its trailing slash (the static export's URLs end in one).
 */
export function pageMetadata(title: string, path: string, description = staticDemo() ? DEMO_DESCRIPTION : DESCRIPTION): Metadata {
  return {
    title,
    description,
    ...(SITE_URL && { metadataBase: new URL(SITE_URL), alternates: { canonical: path } }),
    openGraph: {
      type: "website",
      siteName: SITE_NAME,
      title,
      description,
      ...(SITE_URL && { url: path, images: [OG_IMAGE] }),
    },
    twitter: {
      card: SITE_URL ? "summary_large_image" : "summary",
      title,
      description,
      ...(SITE_URL && { images: [{ url: OG_IMAGE.url, alt: OG_IMAGE.alt }] }),
    },
  };
}

/** A record page's metadata, live or static: its own canonical, never the layout's "/". */
export function recordMetadata(id: string): Metadata {
  return pageMetadata(siteTitle(`Record ${id}`), `/record/${encodeURIComponent(id)}/`);
}

/**
 * The 404 page's: no canonical or og:url of its own (it has no URL to claim), and kept out of search. Without this it
 * would inherit the layout's, which name the home page.
 */
export function notFoundMetadata(): Metadata {
  const title = siteTitle("Page not found");
  return { title, robots: { index: false }, alternates: { canonical: null }, openGraph: { title }, twitter: { title } };
}
