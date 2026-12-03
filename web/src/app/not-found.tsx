import type { Metadata } from "next";
import Link from "next/link";

import { notFoundMetadata } from "@/lib/siteMetadata";

export const metadata: Metadata = notFoundMetadata();

export default function NotFound() {
  return (
    <section className="space-y-2" aria-labelledby="not-found-title">
      <h1 id="not-found-title" className="font-display text-heading font-semibold text-text-primary">
        Page not found
      </h1>
      <p className="text-text-secondary">
        Nothing is at this address. Open the{" "}
        <Link href="/history" className="underline decoration-base-600 underline-offset-2 hover:text-text-primary">
          history
        </Link>
        .
      </p>
    </section>
  );
}
