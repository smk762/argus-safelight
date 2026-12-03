import type { Metadata } from "next";

import { RecordView } from "@/components/RecordView";
import { recordMetadata } from "@/lib/siteMetadata";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  return recordMetadata(id);
}

/** Live: any record id renders on request. The static export uses page.static.tsx instead (see next.config.ts). */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <RecordView id={id} />;
}
