// The static demo's post-build check (scripts/check-static.mjs), run as `npm run build:pages` runs it, on a minimal
// export written to a temporary directory.
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

const SCRIPT = join(__dirname, "..", "..", "scripts", "check-static.mjs");
const W = "[withheld: critical]";
const blockedRecord = (id: string) => ({
  id,
  outcome: "refused",
  outcome_reason: "critical",
  critical: true,
  removed_at: null,
  request: { user_prompt: W, final_prompt: W, expanded_prompt: null },
  guard: {},
});
const servedRecord = (id: string) => ({ id, outcome: "passed", outcome_reason: "", critical: false, removed_at: null, request: { user_prompt: "a red cube", final_prompt: "a red cube", expanded_prompt: null }, guard: {} });
const takeOf = (record: object) => ({ preflight: null, events: [["complete", { record }]] });

let out = "";
afterEach(() => {
  if (out) rmSync(out, { recursive: true, force: true });
  out = "";
});

/** Writes an export holding this tape, runs the check on it, and returns what it reported. */
function check(tape: { records: object[]; takes: string[] }, takes: Record<string, object> = {}) {
  out = mkdtempSync(join(tmpdir(), "safelight-out-"));
  writeFileSync(join(out, "index.html"), '<html><head><meta http-equiv="Content-Security-Policy" content="default-src \'self\'"/></head><body><h1>safelight</h1></body></html>');
  writeFileSync(join(out, "_headers"), "/*\n");
  const root = join(out, "data-tape");
  mkdirSync(join(root, "takes"), { recursive: true });
  writeFileSync(join(root, "tape.json"), JSON.stringify({ files: {}, veiled: [], ...tape }));
  for (const [id, take] of Object.entries(takes)) writeFileSync(join(root, "takes", `${id}.json`), JSON.stringify(take));
  // No OPSEC_DENYLIST: a CI secret must not decide what this test sees.
  const env = { ...process.env, OPSEC_DENYLIST: "", NEXT_PUBLIC_SAFELIGHT_TAPE_URL: "" };
  const run = spawnSync(process.execPath, [SCRIPT, out], { encoding: "utf8", env });
  return { status: run.status, problems: run.stderr.split("\n").slice(1).map((line) => line.trim()).filter(Boolean), stderr: run.stderr };
}

describe("check-static's tape check", () => {
  it("passes a tape whose takes are all listed and withheld", () => {
    const record = blockedRecord("b1");
    const run = check({ records: [record, servedRecord("s1")], takes: ["b1", "s1"] }, { b1: takeOf(record), s1: takeOf(servedRecord("s1")) });
    expect(run.stderr).toBe("");
    expect(run.status).toBe(0);
  });

  it("flags a take file on disk that the tape does not list, or whose record is not on the tape", () => {
    const record = blockedRecord("b1");
    const run = check({ records: [record], takes: ["ghost"] }, { b1: takeOf({ ...record, request: { user_prompt: "the words", final_prompt: "the words" } }), ghost: takeOf(record) });
    expect(run.status).toBe(1);
    expect(run.problems).toContain("takes/b1.json is on disk but the tape lists no take for it");
    expect(run.problems).toContain("takes names ghost, which is not on the tape");
  });

  it("checks everything a blocked record withholds on the copy in a take's complete event", () => {
    const record = blockedRecord("b1");
    const leaky = {
      ...record,
      request: { ...record.request, expanded_prompt: "the expanded words" },
      guard: { preflight: { default: { state: "illegal", result: { explanation: "why" } } }, nudenet: { labels: { FEMALE_BREAST_EXPOSED: 0.9 }, detections: [] } },
    };
    const run = check({ records: [record], takes: ["b1"] }, { b1: takeOf(leaky) });
    expect(run.status).toBe(1);
    expect(run.problems).toEqual([
      "take b1: the complete event's record is blocked but its expanded_prompt is not withheld",
      "take b1: the complete event's record is blocked but keeps SingGuard's explanations",
      "take b1: the complete event's record is blocked but keeps NudeNet's classes (labels or detections)",
    ]);
  });

  it("reports a blocked record's missing take, and goes on checking", () => {
    const leaky = { ...blockedRecord("b2"), request: { user_prompt: "the words", final_prompt: W } };
    const run = check({ records: [blockedRecord("b1"), leaky], takes: ["b1"] });
    expect(run.status).toBe(1);
    expect(run.problems).toEqual(["tape file missing: takes/b1.json", "b2 is blocked but its user_prompt is not withheld"]);
  });

  it("strips every 'input image:', as record_tape.py's blocked() does", () => {
    const record = { ...servedRecord("m1"), outcome: "refused", outcome_reason: "input image: x, input image: minor-exposed" };
    const run = check({ records: [record], takes: [] });
    expect(run.status).toBe(1);
    expect(run.problems).toEqual(["m1 is blocked but its user_prompt is not withheld", "m1 is blocked but its final_prompt is not withheld"]);
  });
});
