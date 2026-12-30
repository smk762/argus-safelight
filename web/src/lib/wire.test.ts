import { readFileSync } from "node:fs";
import { join } from "node:path";

import Ajv2020 from "ajv/dist/2020";
import { describe, expect, it } from "vitest";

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
