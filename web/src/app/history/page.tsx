import type { Metadata } from "next";
import { Suspense } from "react";

import { History } from "@/components/History";
import { pageMetadata, siteTitle } from "@/lib/siteMetadata";

export const metadata: Metadata = pageMetadata(siteTitle("History"), "/history/");

export default function Page() {
  return (
    <Suspense>
      <History />
    </Suspense>
  );
}
