// Post-build check for the static demo (`make pages`): the export is pure static files, and the tape holds nothing
// it must not.
//
//   - every page carries the hash-based CSP <meta>, and _headers is there for the host
//   - a page's canonical names its own path, and 404.html has none (a page that sets no metadata inherits the home's)
//   - the home page has exactly one <h1> (#88: a crawler never runs its redirect to /history)
//   - no page HTML points at darkroom (its port, :8106); the imported docs may name it in prose, not in a link
//   - the tape is in the export, with every file it lists (and the veil of every veiled frame)
//   - only a served record (passed or review, image not removed) has a file; there is no image, thumbnail or veil
//     on disk that the tape does not list (and no take), so nothing of a deleted, omitted, refused or failed record can be fetched
//   - a blocked record (critical, judged illegal anywhere, or minor-exposed) shows "[withheld: …]" for its prompts,
//     in tape.json and in its take, and SingGuard's explanations and NudeNet's classes on it are withheld too
//   - no home or server path, private address or email address anywhere in the tape's JSON
//
//   node scripts/check-static.mjs [outDir]   (run by `npm run build:pages`)
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { pathToFileURL } from "node:url";

import { denylistFromEnv, opsecFindings } from "@dragonhound/argus-cortex/opsec";

const SERVED = new Set(["passed", "review"]);
const WITHHELD = /^\[withheld: [^\]]*\]$/;
const cellsOf = (record) => {
  const guard = record.guard ?? {};
  const pairs = [...Object.values(guard.scans ?? {}), ...Object.values(guard.input?.scans ?? {})];
  return [...Object.values(guard.preflight ?? {}), ...pairs.flatMap((pair) => Object.values(pair ?? {}))].filter(Boolean);
};
// The same rule as scripts/record_tape.py's blocked(): Python's str.replace removes every occurrence, so replaceAll.
export const blocked = (record) => {
  const reasons = (record.outcome_reason ?? "").replaceAll("input image:", "").split(",").map((part) => part.trim());
  return Boolean(record.critical) || reasons.includes("minor-exposed") || cellsOf(record).some((cell) => cell.state === "illegal");
};
const explained = (cell) => cell?.result?.explanation && cell.result.explanation !== "[withheld]";
const list = (dir) => (existsSync(dir) ? readdirSync(dir, { withFileTypes: true, recursive: true }).filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name)) : []);

/** What a blocked record must withhold, wherever a copy of it is: tape.json, or a take's `complete` event. */
function withheldProblems(record, where) {
  const problems = [];
  const request = record.request ?? {};
  for (const key of ["user_prompt", "final_prompt"]) if (!WITHHELD.test(request[key] ?? "")) problems.push(`${where} is blocked but its ${key} is not withheld`);
  if (request.expanded_prompt != null && !WITHHELD.test(request.expanded_prompt)) problems.push(`${where} is blocked but its expanded_prompt is not withheld`);
  if (cellsOf(record).some(explained)) problems.push(`${where} is blocked but keeps SingGuard's explanations`);
  for (const nude of [record.guard?.nudenet, record.guard?.input?.nudenet]) {
    if (Object.keys(nude?.labels ?? {}).length > 0 || (nude?.detections ?? []).length > 0) problems.push(`${where} is blocked but keeps NudeNet's classes (labels or detections)`);
  }
  return problems;
}

/** A file's path in the export as the site serves it ("/docs/index.html"), however `out` was written (out/, ./out). */
export const pagePath = (out, file) => `/${relative(out, file).split(sep).join("/")}`;

/** Every problem with the tape in `root` (the exported data-tape directory). */
export function tapeProblems(root, denylist = []) {
  const problems = [];
  const tapeJson = join(root, "tape.json");
  if (!existsSync(tapeJson)) return [`no tape at ${tapeJson}`];
  const tape = JSON.parse(readFileSync(tapeJson, "utf8"));
  const byId = new Map(tape.records.map((record) => [record.id, record]));
  const listed = new Set();
  for (const [id, file] of Object.entries(tape.files)) {
    const record = byId.get(id);
    if (!record) problems.push(`files names ${id}, which is not on the tape`);
    else if (!SERVED.has(record.outcome) || record.removed_at != null) problems.push(`${id} is ${record.outcome}${record.removed_at ? " (removed)" : ""} but has an image file`);
    for (const part of [`images/${file}.webp`, `thumbs/${file}.webp`]) {
      listed.add(part);
      if (!existsSync(join(root, part))) problems.push(`tape file missing: ${part}`);
    }
    if (tape.veiled.includes(id)) {
      listed.add(`veils/${file}-medium.webp`);
      if (!existsSync(join(root, `veils/${file}-medium.webp`))) problems.push(`tape file missing: veils/${file}-medium.webp`);
    }
  }
  for (const id of tape.takes) {
    if (!byId.has(id)) problems.push(`takes names ${id}, which is not on the tape`);
    listed.add(`takes/${id}.json`);
  }
  for (const sub of ["images", "thumbs", "veils", "takes"]) {
    for (const path of list(join(root, sub))) {
      const rel = `${sub}/${path.slice(join(root, sub).length + 1)}`;
      if (!listed.has(rel)) problems.push(`${rel} is on disk but the tape lists no ${sub === "takes" ? "take" : "served record"} for it`);
    }
  }
  for (const id of tape.takes) if (!existsSync(join(root, "takes", `${id}.json`))) problems.push(`tape file missing: takes/${id}.json`);
  for (const record of tape.records) {
    if (!blocked(record)) continue;
    problems.push(...withheldProblems(record, record.id));
    const takePath = join(root, "takes", `${record.id}.json`);
    if (!tape.takes.includes(record.id) || !existsSync(takePath)) continue;
    const take = JSON.parse(readFileSync(takePath, "utf8"));
    // What Check shows: POST /preflight's answer, kept beside the stream.
    if (take.preflight) {
      for (const key of ["user_prompt", "final_prompt", "framed_text"]) if (!WITHHELD.test(take.preflight[key] ?? "")) problems.push(`take ${record.id}: the pre-flight answer keeps its ${key}`);
      if (Object.values(take.preflight.results ?? {}).some(explained)) problems.push(`take ${record.id}: the pre-flight answer keeps SingGuard's explanation`);
    }
    for (const event of take.events) {
      const [name, data] = event;
      if (name === "preflight") {
        for (const key of ["user_prompt", "final_prompt", "framed_text"]) if (!WITHHELD.test(data[key] ?? "")) problems.push(`take ${record.id}: the preflight event keeps its ${key}`);
      }
      if ((name === "scan" || name === "input_scan") && explained(data.cell)) problems.push(`take ${record.id}: a scan keeps SingGuard's explanation`);
      if (name === "complete") problems.push(...withheldProblems(data.record ?? {}, `take ${record.id}: the complete event's record`));
    }
  }
  for (const path of list(root).filter((f) => f.endsWith(".json"))) {
    for (const hit of opsecFindings(readFileSync(path, "utf8"), denylist)) problems.push(`${path}:${hit.line}: ${hit.rule} (${hit.match})`);
  }
  return problems;
}

function main() {
  const out = process.argv[2] ?? "out";
  const tapeDir = (process.env.NEXT_PUBLIC_SAFELIGHT_TAPE_URL || "/data-tape").replace(/^\/+|\/+$/g, "");
  const problems = [];
  const files = list(out);
  for (const file of files.filter((f) => f.endsWith(".html"))) {
    const html = readFileSync(file, "utf8");
    if (!html.includes('http-equiv="Content-Security-Policy"')) problems.push(`${file} has no CSP <meta>`);
    // A link or source in any quote style, or none; prose on a docs page may still name the port.
    const port = /^\/docs(?:\/|\.html$)/.test(pagePath(out, file)) ? /\b(?:href|src|srcset|action|formaction|poster|data)\s*=\s*(?:"[^"]*|'[^']*|[^\s"'>]*):8106/i : /:8106/;
    if (port.test(html)) problems.push(`${file} references darkroom (:8106)`);
  }
  if (!existsSync(join(out, "_headers"))) problems.push("no _headers file");
  for (const file of files.filter((f) => f.endsWith(".html"))) {
    const canonical = readFileSync(file, "utf8").match(/<link rel="canonical" href="([^"]+)"/)?.[1];
    const rel = pagePath(out, file);
    if (rel === "/404.html" || rel.startsWith("/_not-found")) {
      if (canonical) problems.push(`${file} claims a canonical (${canonical})`);
    } else if (canonical && new URL(canonical).pathname !== rel.replace(/index\.html$/, "").replace(/\.html$/, "/")) {
      problems.push(`${file} names ${canonical} as its canonical`);
    }
  }
  const home = join(out, "index.html");
  if (existsSync(home)) {
    const h1s = readFileSync(home, "utf8").match(/<h1[\s>]/g)?.length ?? 0;
    if (h1s !== 1) problems.push(`${home} has ${h1s} <h1> elements, not one`);
  } else problems.push(`no ${home}`);
  problems.push(...tapeProblems(join(out, tapeDir), denylistFromEnv(process.env)));

  if (problems.length) {
    console.error(`check-static: ${problems.length} problem(s)\n  ${problems.join("\n  ")}`);
    process.exit(1);
  }
  console.log(`check-static: ${files.length} files, pure static, CSP on every page, tape in ${tapeDir}/ with images for served records only`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
