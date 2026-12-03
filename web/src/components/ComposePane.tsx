"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { useCompose } from "./ComposeProvider";
import { LiveView } from "./LiveView";

/**
 * The main pane for `/`: the generation in flight. With none, the page has nothing of its own and goes to the history;
 * until it gets there (and for a crawler, which never runs the redirect) it carries the page's one heading and a link.
 */
export function ComposePane() {
  const { live, stop, clearLive } = useCompose();
  const router = useRouter();
  const idle = live.phase === "idle";

  useEffect(() => {
    if (idle) router.replace("/history");
  }, [idle, router]);

  if (idle) {
    return (
      <section className="space-y-2" aria-labelledby="home-title">
        <h1 id="home-title" className="font-display text-heading font-semibold text-text-primary">
          Argus Safelight
        </h1>
        <p className="text-text-secondary">
          The demo UI for argus-darkroom. Opening the{" "}
          <Link href="/history" className="underline decoration-base-600 underline-offset-2 hover:text-text-primary">
            history
          </Link>
          …
        </p>
      </section>
    );
  }
  return (
    <section className="space-y-4" aria-labelledby="compose-title">
      <h1 id="compose-title" className="font-display text-heading font-semibold text-text-primary">
        Generate
      </h1>
      <LiveView live={live} onStop={stop} onClear={clearLive} />
    </section>
  );
}
