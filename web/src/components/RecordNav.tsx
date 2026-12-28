"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useLayoutEffect } from "react";

import { forgetHistory, historyList } from "@/lib/api";
import { applyHistoryFilter, keyBelongsToField, neighbours, recordHref, type Neighbours } from "@/lib/historyNav";
import { EMPTY_FILTER, historyQuery, parseHistoryFilter, type HistoryFilter } from "@/lib/historyQuery";
import { useLoad } from "@/lib/useLoad";

const STEP = "inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-caption font-medium";
const LIVE = `${STEP} bg-base-700 text-text-primary hover:bg-base-600`;
const OFF = `${STEP} bg-base-800 text-text-muted opacity-60`;

/**
 * Where `id` sits in History's list under `asked`: darkroom filters outcome and mode, as it does for History, and
 * History's own filters are applied on top. A record outside that list falls back to the plain history order. Both
 * lists are kept between record pages (`historyList`), so stepping costs no request.
 */
async function place(id: string, asked: HistoryFilter, fresh = false): Promise<{ nav: Neighbours | null; filter: HistoryFilter }> {
  const inFilter = neighbours(applyHistoryFilter(await historyList(asked), asked).map((record) => record.id), id);
  if (inFilter) return { nav: inFilter, filter: asked };
  const nav = neighbours((await historyList()).map((record) => record.id), id);
  if (nav || fresh) return { nav, filter: EMPTY_FILTER };
  // Not in the kept lists: a record written since they were walked (another tab, another client). Walk once more.
  forgetHistory();
  return place(id, asked, true);
}

/**
 * Previous / Next through History's list, in its order (newest first) and under the filter the record was reached
 * with (carried in the URL), with the position. Disabled at the ends, never wrapping. ← and → step too, unless
 * focus is in a form field or a dialog is open. The links are real hrefs, so the static export's prerendered pages
 * are what they reach.
 */
export function RecordNav({ id }: { id: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const asked = parseHistoryFilter(params);
  const { data } = useLoad(`record-nav|${id}|${historyQuery(asked)}`, () => place(id, asked));
  const nav = data?.nav ?? null;
  const filter = data?.filter ?? EMPTY_FILTER;
  const previous = nav?.previous ? recordHref(nav.previous, filter) : null;
  const next = nav?.next ? recordHref(nav.next, filter) : null;

  // Layout, so the listener holds these neighbour hrefs in the same commit that paints Previous / Next.
  // A passive effect can leave the previous listener (hrefs still null) on screen for a turn, and ←/→ then do nothing.
  useLayoutEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      if (keyBelongsToField(event.target) || document.querySelector("dialog[open]")) return;
      const href = event.key === "ArrowLeft" ? previous : next;
      if (!href) return;
      event.preventDefault();
      router.push(href);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [previous, next, router]);

  if (!nav) return null;
  const narrowed = historyQuery(filter) !== "";
  return (
    <nav aria-label="Records in history order" className="flex items-center justify-end gap-2">
      {previous ? (
        <Link href={previous} rel="prev" className={LIVE} aria-label="Previous record (newer)" aria-keyshortcuts="ArrowLeft">
          <span aria-hidden="true">‹</span> Previous
        </Link>
      ) : (
        <a aria-disabled="true" className={OFF}>
          <span aria-hidden="true">‹</span> Previous
        </a>
      )}
      <span className="min-w-[4.5rem] text-center text-caption text-text-secondary" aria-live="polite">
        {nav.position} of {nav.total}
        {narrowed ? <span className="sr-only"> (filtered history)</span> : null}
      </span>
      {next ? (
        <Link href={next} rel="next" className={LIVE} aria-label="Next record (older)" aria-keyshortcuts="ArrowRight">
          Next <span aria-hidden="true">›</span>
        </Link>
      ) : (
        <a aria-disabled="true" className={OFF}>
          Next <span aria-hidden="true">›</span>
        </a>
      )}
    </nav>
  );
}
