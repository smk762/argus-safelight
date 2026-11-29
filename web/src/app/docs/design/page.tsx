import type { Metadata } from "next";

import { DocPageView } from "@/components/DocPageView";
import { DOC_PAGES } from "@/lib/docsLinks";
import { pageMetadata } from "@/lib/siteMetadata";

export const metadata: Metadata = pageMetadata("Docs: darkroom's design · Argus Safelight", "/docs/design/");

export default function DocsDesign() {
  return <DocPageView page={DOC_PAGES[1]} />;
}
