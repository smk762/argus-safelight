// The opsec gate on images darkroom-sync imports beside darkroom's docs (scripts/darkroom-sync.mjs).
import { describe, expect, it } from "vitest";

import { imageProblems } from "../../scripts/darkroom-sync.mjs";

describe("the opsec gate on imported images", () => {
  const png = (...chunks: string[]) => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0xff, 0xfe]), ...chunks.map((chunk) => Buffer.from(chunk))]);

  it("gates an SVG's text like a doc's", () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><text>/home/someone/shot.png on 192.168.1.20</text></svg>');
    expect(imageProblems("docs/diagram.svg", svg)).toEqual([
      "docs/diagram.svg:1: opsec: private IPv4 address: 192.168.1.20",
      "docs/diagram.svg:1: opsec: home directory path: /home/someone",
    ]);
    expect(imageProblems("docs/diagram.svg", Buffer.from("<svg/>"))).toEqual([]);
  });

  it("refuses a raster that carries EXIF or XMP, and passes one that carries neither", () => {
    expect(imageProblems("docs/a.png", png("IDAT"))).toEqual([]);
    expect(imageProblems("docs/a.png", png("eXIf", "IDAT"))).toEqual(["docs/a.png: carries EXIF metadata; strip it in darkroom"]);
    expect(imageProblems("docs/a.jpg", png("Exif\0\0", "<x:xmpmeta"))).toEqual(["docs/a.jpg: carries EXIF metadata; strip it in darkroom", "docs/a.jpg: carries XMP metadata; strip it in darkroom"]);
  });
});
