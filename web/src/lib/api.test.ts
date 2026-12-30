import { afterEach, describe, expect, it, vi } from "vitest";

import { forgetHistory, generate, getRecords, historyList, preflight, removeImage, type GenerateHandlers } from "./api";
import type { GenerateRequest, GenerationRecord } from "./types";

afterEach(() => {
  forgetHistory();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("getRecords", () => {
  it("sends its filters on an engine whose URLSearchParams has no size", async () => {
    vi.spyOn(URLSearchParams.prototype, "size", "get").mockReturnValue(undefined as unknown as number);
    const fetch = vi.fn(async () => new Response(JSON.stringify({ records: [], total: 0, page: 2, page_size: 50 })));
    vi.stubGlobal("fetch", fetch);
    await getRecords({ outcome: "refused", page: 2, pageSize: 50 });
    expect(fetch).toHaveBeenCalledWith(expect.stringMatching(/\/records\?outcome=refused&page=2&page_size=50$/));
  });

  it("asks for /records with no query string when nothing is filtered", async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ records: [], total: 0, page: 1, page_size: 50 })));
    vi.stubGlobal("fetch", fetch);
    await getRecords();
    expect(fetch).toHaveBeenCalledWith(expect.stringMatching(/\/records$/));
  });
});

// #69: Previous/Next on a record page walks this list; it must not download the whole history on every record page.
describe("historyList", () => {
  /** A darkroom holding `count` records, serving pages of at most 2, so the walk takes several requests. */
  function darkroom(count: number) {
    const fetch = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method) return new Response(JSON.stringify({}));
      const query = new URL(url).searchParams;
      const page = Number(query.get("page") ?? 1);
      const records = Array.from({ length: count }, (_, i) => ({ id: `r${i}` })).slice((page - 1) * 2, page * 2);
      return new Response(JSON.stringify({ records, total: count, page, page_size: 2 }));
    });
    vi.stubGlobal("fetch", fetch);
    return fetch;
  }
  const reads = (fetch: ReturnType<typeof darkroom>) => fetch.mock.calls.filter(([, init]) => !init?.method).map(([url]) => String(url));

  it("walks every page once, then answers from what it kept", async () => {
    const fetch = darkroom(5);
    expect((await historyList()).map((record) => record.id)).toEqual(["r0", "r1", "r2", "r3", "r4"]);
    expect(reads(fetch)).toHaveLength(3);
    await historyList();
    expect(reads(fetch)).toHaveLength(3);
  });

  it("has darkroom filter outcome and mode, as History does, and keeps each filter's list apart", async () => {
    const fetch = darkroom(1);
    await historyList({ outcome: "refused", mode: "nsfw" });
    await historyList();
    expect(reads(fetch)).toEqual([expect.stringMatching(/\/records\?outcome=refused&mode=nsfw&page=1&page_size=200$/), expect.stringMatching(/\/records\?page=1&page_size=200$/)]);
  });

  it("walks again after a write, but not after a pre-flight", async () => {
    const fetch = darkroom(1);
    await historyList();
    await preflight({} as GenerateRequest);
    await historyList();
    expect(reads(fetch)).toHaveLength(1);
    await removeImage("r0");
    await historyList();
    expect(reads(fetch)).toHaveLength(2);
  });

  it("does not keep a walk that failed", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("down", { status: 503 })));
    await expect(historyList()).rejects.toThrow();
    const fetch = darkroom(1);
    expect(await historyList()).toHaveLength(1);
    expect(reads(fetch)).toHaveLength(1);
  });
});

describe("generate", () => {
  const handlers: GenerateHandlers = {
    onPreflight: () => {},
    onQueued: () => {},
    onProgress: () => {},
    onInputScan: () => {},
    onScan: () => {},
  };

  it("returns the record when the stream errors after the complete event", async () => {
    const finished = { id: "rec-done", outcome: "passed" } as GenerationRecord;
    const encoder = new TextEncoder();
    let step = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (step++ === 0) {
          controller.enqueue(encoder.encode(`event: complete\ndata: ${JSON.stringify({ record: finished })}\n\n`));
        } else {
          controller.error(new TypeError("network reset"));
        }
      },
    });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } })));
    await expect(generate({} as GenerateRequest, handlers)).resolves.toEqual(finished);
  });

  it("still rejects when the stream errors before a complete event", async () => {
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.error(new TypeError("network reset"));
      },
    });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } })));
    await expect(generate({} as GenerateRequest, handlers)).rejects.toThrow("network reset");
  });
});
