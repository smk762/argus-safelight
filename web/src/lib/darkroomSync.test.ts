// The opsec gate on images darkroom-sync imports beside darkroom's docs (scripts/darkroom-sync.mjs).
import { describe, expect, it } from "vitest";

import { imageProblems, relativeImages } from "../../scripts/darkroom-sync.mjs";

const u32be = (n: number) => Buffer.from([n >>> 24, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff]);
const u32le = (n: number) => Buffer.from([n & 0xff, (n >>> 8) & 0xff, (n >>> 16) & 0xff, n >>> 24]);
const u16be = (n: number) => Buffer.from([n >>> 8, n & 0xff]);

/** A PNG laid out chunk by chunk (the gate reads the layout, not the CRCs). */
const png = (...chunks: [string, string | Buffer][]) =>
  Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    ...[["IHDR", Buffer.alloc(13)] as [string, Buffer], ...chunks, ["IEND", ""] as [string, string]].flatMap(([type, data]) => [u32be(Buffer.from(data).length), Buffer.from(type), Buffer.from(data), Buffer.alloc(4)]),
  ]);
/** A JPEG: SOI, the given segments, then a scan whose entropy-coded bytes the gate must not read. */
const jpeg = (...segments: [number, string][]) =>
  Buffer.concat([Buffer.from([0xff, 0xd8]), ...segments.flatMap(([marker, data]) => [Buffer.from([0xff, marker]), u16be(data.length + 2), Buffer.from(data, "latin1")]), Buffer.from([0xff, 0xda, 0x00, 0x02]), Buffer.from("Exif\0\0 COM"), Buffer.from([0xff, 0xd9])]);
/** A one-pixel GIF with no colour tables, with these extensions (label, data) ahead of the image. */
const gif = (...extensions: [number, string][]) =>
  Buffer.concat([
    Buffer.from("GIF89a"),
    Buffer.from([1, 0, 1, 0, 0x00, 0, 0]),
    ...extensions.flatMap(([label, data]) => [Buffer.from([0x21, label, data.length]), Buffer.from(data, "latin1"), Buffer.from([0])]),
    Buffer.from([0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0x00, 0x02, 0x02, 0x44, 0x01, 0x00]),
    Buffer.from([0x3b]),
  ]);
const webp = (...chunks: [string, string][]) => {
  const body = Buffer.concat(chunks.flatMap(([type, data]) => [Buffer.from(type), u32le(data.length), Buffer.from(data), Buffer.alloc(data.length & 1)]));
  return Buffer.concat([Buffer.from("RIFF"), u32le(4 + body.length), Buffer.from("WEBP"), body]);
};

describe("the opsec gate on imported images", () => {
  it("gates an SVG's text like a doc's", () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><text>/home/someone/shot.png on 192.168.1.20</text></svg>');
    expect(imageProblems("docs/diagram.svg", svg)).toEqual([
      "docs/diagram.svg:1: opsec: private IPv4 address: 192.168.1.20",
      "docs/diagram.svg:1: opsec: home directory path: /home/someone",
    ]);
    expect(imageProblems("docs/diagram.svg", Buffer.from("<svg/>"))).toEqual([]);
  });

  it("passes a clean raster in every format it reads, even when its pixel data holds a metadata marker", () => {
    expect(imageProblems("docs/a.png", png(["IDAT", "eXIf Exif\0\0 tEXt <x:xmpmeta"]))).toEqual([]);
    expect(imageProblems("docs/a.jpg", jpeg([0xe0, "JFIF\0"]))).toEqual([]);
    expect(imageProblems("docs/a.gif", gif([0xff, "NETSCAPE2.0\x03\x01\x00\x00"]))).toEqual([]);
    expect(imageProblems("docs/a.webp", webp(["VP8L", "EXIF XMP "]))).toEqual([]);
  });

  it("refuses EXIF and XMP in each format", () => {
    expect(imageProblems("docs/a.png", png(["eXIf", "MM\0*"], ["IDAT", "x"]))).toEqual(["docs/a.png: carries a PNG eXIf chunk; refused, fix it in darkroom"]);
    expect(imageProblems("docs/a.jpg", jpeg([0xe1, "Exif\0\0MM"]))).toEqual(["docs/a.jpg: carries JPEG EXIF; refused, fix it in darkroom"]);
    expect(imageProblems("docs/a.webp", webp(["VP8L", "x"], ["XMP ", "<x:xmpmeta/>"]))).toEqual(["docs/a.webp: carries a WebP XMP chunk; refused, fix it in darkroom"]);
  });

  it("refuses the text chunks and comments a raster can carry", () => {
    expect(imageProblems("docs/a.png", png(["tEXt", "Author\0someone"], ["iTXt", "Comment\0\0\0\0\0hi"], ["IDAT", "x"]))).toEqual([
      "docs/a.png: carries a PNG tEXt chunk; refused, fix it in darkroom",
      "docs/a.png: carries a PNG iTXt chunk; refused, fix it in darkroom",
    ]);
    expect(imageProblems("docs/a.gif", gif([0xfe, "made on gpu-box"]))).toEqual(["docs/a.gif: carries a GIF comment; refused, fix it in darkroom"]);
    expect(imageProblems("docs/a.jpg", jpeg([0xfe, "made on gpu-box"]))).toEqual(["docs/a.jpg: carries a JPEG comment; refused, fix it in darkroom"]);
  });

  it("refuses bytes after a raster's end marker, and a JPEG comment that sits between scans", () => {
    expect(imageProblems("docs/a.png", Buffer.concat([png(["IDAT", "x"]), Buffer.from("\n/home/someone")]))).toEqual([
      "docs/a.png: carries bytes after the PNG IEND; refused, fix it in darkroom",
    ]);
    expect(imageProblems("docs/a.gif", Buffer.concat([gif(), Buffer.from("made on gpu-box")]))).toEqual([
      "docs/a.gif: carries bytes after the GIF trailer; refused, fix it in darkroom",
    ]);
    const comment = Buffer.concat([Buffer.from([0xff, 0xfe]), u16be(2 + "made on gpu-box".length), Buffer.from("made on gpu-box")]);
    const afterScan = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xda, 0x00, 0x02]), Buffer.from([0x11, 0xff, 0x00, 0x22]), comment, Buffer.from([0xff, 0xd9])]);
    expect(imageProblems("docs/a.jpg", afterScan)).toEqual(["docs/a.jpg: carries a JPEG comment; refused, fix it in darkroom"]);
    const trailed = Buffer.concat([jpeg([0xe0, "JFIF\0"]), Buffer.from("\n/home/someone")]);
    expect(imageProblems("docs/a.jpg", trailed)).toEqual(["docs/a.jpg: carries bytes after the JPEG EOI; refused, fix it in darkroom"]);
  });

  it("passes a JPEG scan that holds a stuffed FF or a restart marker, and refuses a short or overrun WebP", () => {
    const withRestart = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xda, 0x00, 0x02, 0x11, 0xff, 0xd0, 0x22, 0xff, 0xd9])]);
    expect(imageProblems("docs/a.jpg", withRestart)).toEqual([]);
    const overrun = webp(["VP8L", "x"]);
    overrun.writeUInt32LE(100, 16);
    expect(imageProblems("docs/a.webp", overrun)).toEqual(["docs/a.webp: carries a truncated WebP; refused, fix it in darkroom"]);
    expect(imageProblems("docs/a.webp", Buffer.concat([webp(["VP8L", "x"]), Buffer.from([0])]))).toEqual([
      "docs/a.webp: carries a malformed WebP; refused, fix it in darkroom",
    ]);
    expect(imageProblems("docs/a.webp", Buffer.concat([webp(["VP8L", "x"]), Buffer.from("\n/home/someone")]))).toEqual([
      "docs/a.webp: carries a truncated WebP; refused, fix it in darkroom",
    ]);
  });

  it("refuses a raster in a format it does not read", () => {
    const bmp = Buffer.concat([Buffer.from("BM"), Buffer.alloc(60, 0xff)]);
    expect(imageProblems("docs/a.bmp", bmp)).toEqual(["docs/a.bmp: carries no format the gate reads (PNG, JPEG, GIF, WebP or SVG); refused, fix it in darkroom"]);
  });
});

describe("relativeImages", () => {
  it("skips a reference with no path or one that names a directory, which git cannot show as a file", () => {
    const doc = "![a](?v=1) ![b](#top) ![c](./) ![d](docs/) ![e](docs/diagram.svg?v=2) <img src=\"./shot.png#x\">";
    expect(relativeImages(doc).sort()).toEqual(["docs/diagram.svg", "shot.png"]);
  });

  it("still keeps only paths inside the repo", () => {
    expect(relativeImages("![a](../secret.png) ![b](/etc/x.png) ![c](https://x.test/b.svg) ![d](img/ok.png)")).toEqual(["img/ok.png"]);
  });
});
