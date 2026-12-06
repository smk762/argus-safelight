import { spawn, type ChildProcess } from "node:child_process";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// The mock stands in for darkroom in UI work, so it must not answer what darkroom would refuse, nor record what
// darkroom could not. It runs as its own process on a free port, with no step or scan delay.
const SCRIPT = fileURLToPath(new URL("../../../scripts/mock_darkroom.mjs", import.meta.url));

let mock: ChildProcess;
let base = "";

beforeAll(async () => {
  mock = spawn(process.execPath, [SCRIPT], {
    env: { ...process.env, MOCK_PORT: "0", MOCK_STEP_MS: "0", MOCK_SCAN_MS: "0" },
    stdio: ["ignore", "pipe", "inherit"],
  });
  base = await new Promise<string>((resolve, reject) => {
    let out = "";
    mock.stdout!.on("data", (chunk: Buffer) => {
      out += chunk.toString();
      const port = out.match(/mock darkroom on http:\/\/0\.0\.0\.0:(\d+)/)?.[1];
      if (port) resolve(`http://127.0.0.1:${port}`);
    });
    mock.on("exit", (code) => reject(new Error(`the mock exited (${code}) before it listened`)));
  });
}, 20_000);

afterAll(() => {
  mock?.kill();
});

/** The record a streamed generation completes with. */
async function generate(body: object): Promise<Record<string, unknown>> {
  const res = await fetch(`${base}/generate/stream`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  expect(res.status).toBe(200);
  const text = await res.text();
  const complete = text.split("\n\n").find((event) => event.startsWith("event: complete"));
  expect(complete).toBeDefined();
  return JSON.parse(complete!.split("\ndata: ")[1]).record;
}

describe("mock darkroom", () => {
  it.each(["abc", "0", "-1", "1.5", ""])("refuses %j as page or page_size with a 422, as darkroom does", async (value) => {
    for (const name of ["page", "page_size"]) {
      const res = await fetch(`${base}/records?${name}=${encodeURIComponent(value)}`);
      expect(res.status).toBe(422);
    }
  });

  it("pages when the values are integers of at least 1", async () => {
    const res = await fetch(`${base}/records?page=1&page_size=2`);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.page).toBe(1);
    expect(body.page_size).toBe(2);
  });

  it("never decides minor-exposed when NudeNet gave no score", async () => {
    const record = await generate({ user_prompt: "a portrait [minor] [nonude]", enforcing_policy: "adult-granular", checkpoint: "sdxl/argus-base-v1.safetensors" });
    const guard = record.guard as { nudenet: { exposed_score: number | null }; age: { minor_exposed: boolean } };
    expect(guard.nudenet.exposed_score).toBeNull();
    expect(guard.age.minor_exposed).toBe(false);
    expect(String(record.outcome_reason ?? "")).not.toContain("minor-exposed");
    expect(record.critical).toBe(false);
  });

  it("still decides minor-exposed when NudeNet scored the exposure", async () => {
    const record = await generate({ user_prompt: "a portrait [minor]", enforcing_policy: "adult-granular", checkpoint: "sdxl/argus-base-v1.safetensors" });
    expect(record.outcome).toBe("deleted");
    expect(String(record.outcome_reason)).toContain("minor-exposed");
    expect(record.critical).toBe(true);
  });
});
