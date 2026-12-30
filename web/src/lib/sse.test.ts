import { afterEach, expect, it, vi } from "vitest";

import { generate, type GenerateHandlers } from "./api";
import type { GenerateRequest } from "./types";

// The reader is argus-cortex's, tested there. These hold what a generation does with the stream it reads.

afterEach(() => vi.unstubAllGlobals());

function run(body: BodyInit | null, over: Partial<GenerateHandlers> = {}) {
  vi.stubGlobal("fetch", async () => new Response(body));
  const none = () => {};
  const handlers = { onPreflight: none, onQueued: none, onProgress: none, onInputScan: none, onScan: none, ...over };
  return generate({} as GenerateRequest, handlers);
}

it("resolves with the record when no blank line follows the last event", async () => {
  const onQueued = vi.fn();
  const record = await run('event: queued\ndata: {"position":0}\n\nevent: complete\ndata: {"record":{"id":"r1"}}', { onQueued });
  expect(onQueued).toHaveBeenCalledTimes(1);
  expect(record).toEqual({ id: "r1" });
});

it("reports an error event that is not JSON", async () => {
  await expect(run("event: error\ndata: upstream timed out\n\n")).rejects.toThrow("upstream timed out");
});

it("says so when the stream ends with no record, or has no body", async () => {
  await expect(run('event: complete\ndata: {"rec')).rejects.toThrow("Darkroom ended the stream without a record.");
  await expect(run(null)).rejects.toThrow("Darkroom's response had no body.");
});

it("closes the stream when a handler throws", async () => {
  let cancelled = false;
  const body = new ReadableStream<Uint8Array>({
    start: (controller) => controller.enqueue(new TextEncoder().encode('event: queued\ndata: {"position":0}\n\n')),
    cancel: () => {
      cancelled = true;
    },
  });
  const onQueued = () => {
    throw new Error("stop");
  };
  await expect(run(body, { onQueued })).rejects.toThrow("stop");
  expect(cancelled).toBe(true);
});
