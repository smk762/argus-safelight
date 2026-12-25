import { spawn, type ChildProcess } from "node:child_process";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// The mock stands in for darkroom in UI work, so it must not answer what darkroom would refuse, nor record what
// darkroom could not. It runs as its own process on a free port, with no step or scan delay.
const SCRIPT = fileURLToPath(new URL("../../../scripts/mock_darkroom.mjs", import.meta.url));

let mock: ChildProcess;
let base = "";
let boundHost = "";

beforeAll(async () => {
  // The mock's own defaults: nothing the caller's environment sets for the bind address or devmode.
  const env = { ...process.env };
  delete env.MOCK_HOST;
  delete env.MOCK_DEVMODE;
  mock = spawn(process.execPath, [SCRIPT], {
    env: { ...env, MOCK_PORT: "0", MOCK_STEP_MS: "0", MOCK_SCAN_MS: "0" },
    stdio: ["ignore", "pipe", "inherit"],
  });
  base = await new Promise<string>((resolve, reject) => {
    let out = "";
    mock.stdout!.on("data", (chunk: Buffer) => {
      out += chunk.toString();
      const bound = out.match(/mock darkroom on http:\/\/([^:/\s]+):(\d+)/);
      if (bound) {
        boundHost = bound[1];
        resolve(`http://127.0.0.1:${bound[2]}`);
      }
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

const SDXL = { user_prompt: "a lighthouse", enforcing_policy: "adult-granular", checkpoint: "sdxl/argus-base-v1.safetensors" };

async function post(path: string, body: object, headers: Record<string, string> = {}): Promise<Response> {
  return fetch(`${base}${path}`, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });
}

describe("mock darkroom defaults", () => {
  it("listens on loopback unless MOCK_HOST says otherwise", () => {
    expect(boundHost).toBe("127.0.0.1");
  });

  it("starts with devmode off, so the purge routes are not there", async () => {
    const health = await (await fetch(`${base}/health`)).json();
    expect(health.devmode).toBe(false);
    expect((await post("/purge", { confirm: "purge" })).status).toBe(404);
    expect((await post("/purge/fx-passed", { confirm: "purge" })).status).toBe(404);
  });
});

describe("mock darkroom CORS", () => {
  it("lets a page on any site read", async () => {
    const res = await fetch(`${base}/records?page_size=1`, { headers: { Origin: "http://elsewhere.example" } });
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
  });

  it("refuses a write from a page on another host, preflight and request alike", async () => {
    const preflight = await fetch(`${base}/generate/stream`, { method: "OPTIONS", headers: { Origin: "http://elsewhere.example", "Access-Control-Request-Method": "POST" } });
    expect(preflight.headers.get("access-control-allow-methods")).not.toMatch(/POST|DELETE/);
    for (const origin of ["http://elsewhere.example", "null"]) {
      expect((await post("/generate/stream", SDXL, { Origin: origin })).status).toBe(403);
      expect((await fetch(`${base}/record/fx-passed`, { method: "DELETE", headers: { Origin: origin } })).status).toBe(403);
    }
    expect((await fetch(`${base}/record/fx-passed`)).status).toBe(200);
  });

  it("lets a page on the host it called write, localhost and 127.0.0.1 alike", async () => {
    for (const origin of ["http://localhost:3097", "http://127.0.0.1:3000"]) {
      const preflight = await fetch(`${base}/generate/stream`, { method: "OPTIONS", headers: { Origin: origin, "Access-Control-Request-Method": "POST" } });
      expect(preflight.headers.get("access-control-allow-methods")).toMatch(/POST/);
      const res = await post("/generate/stream", SDXL, { Origin: origin });
      expect(res.status).toBe(200);
      await res.text();
    }
  });
});

describe("mock darkroom sampling size", () => {
  it.each([1.5, 0, -8, "512"])("refuses a width or height of %j with a 422, as darkroom's request model does", async (value) => {
    for (const name of ["width", "height"]) {
      expect((await post("/generate/stream", { ...SDXL, sampling: { [name]: value } })).status).toBe(422);
    }
  });

  it("refuses an edge it would have to draw hundreds of MiB for", async () => {
    const res = await post("/generate/stream", { ...SDXL, sampling: { width: 200_000, height: 200_000 } });
    expect(res.status).toBe(400);
    expect((await fetch(`${base}/health`)).status).toBe(200);
  });

  it("renders a size in range at that size", async () => {
    const record = await generate({ ...SDXL, sampling: { width: 64, height: 96 } });
    expect(record.image).toMatchObject({ width: 64, height: 96 });
  });
});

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
