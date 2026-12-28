import { readFileSync } from "node:fs";
import { join } from "node:path";

import Ajv2020 from "ajv/dist/2020";
import { describe, expect, it } from "vitest";

import { opsecHits } from "../../scripts/opsec.mjs";
import { versionFromDescribe } from "../../scripts/darkroom-sync.mjs";
import { fixtureRecords } from "./fixture.test-util";

const WEB = join(__dirname, "..", "..");
const schema = JSON.parse(readFileSync(join(WEB, "schema", "darkroom-wire.schema.json"), "utf8"));

describe("the fixture against darkroom's wire schema", () => {
  const ajv = new Ajv2020({ strict: false, allErrors: true, validateFormats: false });
  // Every field present, as darkroom serializes a record, and nothing darkroom would drop.
  const serialized = structuredClone(schema);
  for (const def of Object.values(serialized.$defs) as { properties?: object; required?: string[]; additionalProperties?: boolean }[]) {
    if (!def.properties) continue;
    def.required = Object.keys(def.properties);
    def.additionalProperties = false;
  }
  ajv.addSchema(serialized, "darkroom");

  it.each(fixtureRecords().map((record) => [record.id, record]))("%s is a record darkroom would serve", (_id, record) => {
    const validate = ajv.getSchema("darkroom#/$defs/GenerationRecord")!;
    expect(validate(record), ajv.errorsText(validate.errors)).toBe(true);
  });
});

describe("the sync record's version", () => {
  it("reads hatch-vcs's version from git describe", () => {
    expect(versionFromDescribe("v0.1.3-0-g3cf0818")).toBe("0.1.3");
    expect(versionFromDescribe("v0.1.3-18-g3cf0818\n")).toBe("0.1.4.dev18+g3cf0818");
    expect(() => versionFromDescribe("3cf0818")).toThrow();
  });
});

describe("the opsec gate", () => {
  it("passes loopback, placeholders and container paths", () => {
    expect(opsecHits("darkroom on 127.0.0.1:8106, ComfyUI at http://<GPU_HOST>:8188, workflows in /app/examples")).toEqual([]);
  });

  it("passes a bare ~/, which names no one (the suite file is ~/.config/argus/suite.env)", () => {
    expect(opsecHits("read from `~/.config/argus/suite.env` (mode 600)")).toEqual([]);
  });

  it("refuses private addresses, home paths and emails, with the line", () => {
    const hits = opsecHits("one\nhttp://192.168.200.20:8106\n/home/someone/models\nmail a@b.example\nfe80::1:2\n");
    expect(hits.map((hit) => [hit.line, hit.kind])).toEqual([
      [2, "private IPv4 address"],
      [3, "home directory path"],
      [4, "email address"],
      [5, "link-local or unique-local IPv6 address"],
    ]);
  });

  it("refuses CGNAT (100.64.0.0/10) and all of fe80::/10, and stops at their edges", () => {
    const hits = opsecHits("tailnet 100.64.0.1\n100.127.255.254\nfeb0::1:2\npublic 100.63.0.1 and 100.128.0.1\n");
    expect(hits.map((hit) => [hit.line, hit.kind])).toEqual([
      [1, "private IPv4 address"],
      [2, "private IPv4 address"],
      [3, "link-local or unique-local IPv6 address"],
    ]);
  });

  it("refuses a link-local or unique-local IPv6 address that ends in ::", () => {
    const hits = opsecHits("fe80::\nprefix fd7a:115c:: here\nfd7a:115c:a1e0::/48\nfd00::\n");
    expect(hits.map((hit) => [hit.line, hit.match])).toEqual([
      [1, "fe80::"],
      [2, "fd7a:115c::"],
      [3, "fd7a:115c:a1e0::"],
      [4, "fd00::"],
    ]);
  });

  it("refuses a bare user@host (an ssh or scp target), and passes a placeholder", () => {
    const hits = opsecHits("ssh smk@dragon\nrsync -a out/ smk@gpu-box:/data\nssh <user>@<GPU_HOST>\nnpm i @types/node\n");
    expect(hits.map((hit) => [hit.line, hit.kind, hit.match])).toEqual([
      [1, "user@host", "smk@dragon"],
      [2, "user@host", "smk@gpu-box"],
    ]);
  });

  it("refuses a user@ a public IP address, an IPv6 literal included", () => {
    const hits = opsecHits("scp out smk@203.0.113.5:/data\nssh smk@[2001:db8::5]\n");
    expect(hits.map((hit) => [hit.line, hit.kind, hit.match])).toEqual([
      [1, "user@host", "smk@203.0.113.5"],
      [2, "user@host", "smk@[2001:db8::5]"],
    ]);
  });

  it("refuses a dotted user@host whose last label has a digit", () => {
    const hits = opsecHits("ssh smk@gpu-box.lan1\nssh smk@dragon.h1:/data\n");
    expect(hits.map((hit) => [hit.line, hit.kind, hit.match])).toEqual([
      [1, "user@host", "smk@gpu-box.lan1"],
      [2, "user@host", "smk@dragon.h1"],
    ]);
  });

  it("refuses a user@host that ends a sentence or a line with a period", () => {
    const hits = opsecHits("Log in as smk@dragon. Then run it.\nssh smk@gpu-box.\n");
    expect(hits.map((hit) => [hit.line, hit.kind, hit.match])).toEqual([
      [1, "user@host", "smk@dragon"],
      [2, "user@host", "smk@gpu-box"],
    ]);
  });

  it("refuses a Windows or ~user home directory, and still passes a bare ~/", () => {
    const hits = opsecHits("C:\\Users\\smk\\models\nC:/Users/smk/models\n~smk/models\n~/.config/argus/suite.env\n");
    expect(hits.map((hit) => [hit.line, hit.kind])).toEqual([
      [1, "home directory path"],
      [2, "home directory path"],
      [3, "home directory path"],
    ]);
  });

  it("passes a package or action version, and still refuses an ssh target and an IPv4 host", () => {
    expect(opsecHits("uses: actions/checkout@v4\npnpm@9.1.0\nreact@18\nnpx create-vite@latest\neslint-config-next@next\n")).toEqual([]);
    const hits = opsecHits("ssh smk@dragon\nscp out smk@203.0.113.5:/data\n");
    expect(hits.map((hit) => [hit.line, hit.kind, hit.match])).toEqual([
      [1, "user@host", "smk@dragon"],
      [2, "user@host", "smk@203.0.113.5"],
    ]);
  });

  it.each([
    "actions/checkout@v4", "actions/checkout@v4.2.2", "pnpm@9.1.0", "react@18", "react@18.x", "react@19.0.0-rc.1", "next@15.0.0-canary.12",
    "vite@6.0.0-beta", "create-vite@latest", "eslint-config-next@next", "react@18/umd/react.js", "Use react@18.", "react@18: the default", "(react@next)",
    "react@19.0.0-rc-66855b96-20241106", "react@19.0.0-canary-fd2b3e13d3-20241004", "p@1.0.0-0", "p@3.1-rc2", "react@18.2.0:12", "react@18.2.0:12:5",
  ])("passes a package or action version: %s", (text) => {
    expect(opsecHits(text)).toEqual([]);
  });

  it.each([
    "smk@3-box", "smk@3.1-box", "smk@3.box1", "smk@10.1.2-box", "smk@v2-box", "smk@v2.box1", "smk@next-box", "smk@next.lan1", "smk@latest-box",
    "smk@latest.lan1", "smk@NEXT-box", "smk@3d-box", "smk@nextbox", "smk@v2box", "smk@203.0.113.5",
    "smk@v4-beta", "smk@22-slim", "smk@3.1-0", "smk@3.1-dev-bed", "smk@1.0.0-box", "smk@1.0.0-dev-box",
  ])("refuses a host whose name starts like a version or tag: %s", (target) => {
    for (const text of [`ssh ${target}`, `scp out ${target}:/data`, `Log in as ${target}.`]) {
      expect(opsecHits(text)).toEqual([{ kind: "user@host", match: target, line: 1 }]);
    }
  });

  it.each(["smk@next:/data", "smk@latest:~/out", "smk@3:data", "smk@3.1:12", "smk@3.1.2:12/data"])("refuses an scp path on a host named like a version or tag: %s", (target) => {
    expect(opsecHits(`scp out ${target}`).map((hit) => hit.kind)).toEqual(["user@host"]);
  });

  it.each(["-dev.", "-dev", "-", ".", ":", "-rc-"])("judges a long run after 1.0.0%s without slowing down", (separator) => {
    for (const run of ["1".repeat(50_000), "1.".repeat(25_000), "1-".repeat(25_000)]) {
      const started = performance.now();
      expect(opsecHits(`a@1.0.0${separator}${run}x`).length).toBeGreaterThan(0);
      expect(performance.now() - started).toBeLessThan(1000);
    }
  });

  it("reads a long run of name characters once, and still refuses the user it ends in", () => {
    const run = "a.".repeat(25_000);
    const started = performance.now();
    expect(opsecHits(run)).toEqual([]);
    expect(opsecHits(`${run}smk@dragon`).map((hit) => hit.kind)).toEqual(["user@host"]);
    expect(opsecHits("--smk@dragon\n.smk@b.example\n--@media").map((hit) => [hit.line, hit.kind])).toEqual([
      [1, "user@host"],
      [2, "email address"],
    ]);
    expect(performance.now() - started).toBeLessThan(1000);
  });

  it("matches the private denylist without echoing the term", () => {
    const hits = opsecHits("hosted on Secret-Box today", ["secret-box"]);
    expect(hits).toEqual([{ kind: "denylisted term", match: "(withheld)", line: 1 }]);
  });

  it("reports a denylisted term on its own line when case folding changes the string's length", () => {
    // U+0130 lowercases to i + a combining dot, so an index in the lowercased text is not an index in the original.
    const hits = opsecHits("\u0130\u0130s\n", ["s"]);
    expect(hits).toEqual([{ kind: "denylisted term", match: "(withheld)", line: 1 }]);
  });
});
