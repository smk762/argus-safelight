// The opsec gate for imported docs. It fails closed: a hit refuses the import,
// and nothing is redacted. Loopback (127.0.0.1, localhost) and the `.env`
// placeholders (<GPU_HOST>, <LAN_HOST>, ...) are fine, and so is `~/`; anything that names a
// real machine, a home directory or a person is not.

// The name before an @, tried once per run of name characters and not again at each word inside it.
const USER_AT = String.raw`(?<![\w.%+-])[.%+-]*\w[\w.%+-]*@`;
const EMAIL_DOMAIN = String.raw`[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}\b`;
// Every repeated part below starts with a separator it must have, so a long name has one reading and is judged in
// linear time. A hash is read only after a three-part version, and so is a line number (`react@18.2.0:12`).
const PRERELEASE_TAG = String.raw`-(?:alpha|beta|canary|dev|experimental|next|nightly|pre|preview|rc)\d*`;
const FULL_VERSION = String.raw`v?\d+\.\d+\.\d+(?:${PRERELEASE_TAG}(?:[.-][0-9a-f]+)*|-\d+)?(?::\d+(?::\d+)?(?![/~]))?`;
const SHORT_VERSION = String.raw`v?\d+(?:(?:\.\d+){0,2}\.x|\.\d+(?:${PRERELEASE_TAG}(?:[.-]\d+)*)?)?`;
const PACKAGE_VERSION = String.raw`(?:${FULL_VERSION}|${SHORT_VERSION}|latest|next)(?![\w-]|\.\w|:[\w~/.])`;

const PATTERNS = [
  // RFC 1918, plus 100.64.0.0/10 (CGNAT), which Tailscale and other overlay networks address hosts in (as argus-cull's).
  ["private IPv4 address", /\b(?:10\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])|192\.168|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7]))\.\d{1,3}\.\d{1,3}\b/g],
  ["link-local IPv4 address", /\b169\.254\.\d{1,3}\.\d{1,3}\b/g],
  // fe80::/10 is fe80 to febf, not fe80 alone; fc00::/7 is unique-local. A compressed address may end in `::`
  // (fe80::, fd7a:115c::), so the end is "no more address", not a word boundary.
  ["link-local or unique-local IPv6 address", /\b(?:fe[89ab][0-9a-f]|f[cd][0-9a-f]{2})(?::[0-9a-f]{0,4}){2,7}(?![0-9a-f:])/gi],
  // A path that names a user. `~/.config/argus/suite.env` names no one and is where the suite's docs put shared
  // settings, so a bare `~/` is allowed, as in argus-cull's and argus-handbook's gates.
  ["home directory path", /(?:\/home\/|\/Users\/|\/root\/)[\w.-]+|\b[A-Za-z]:[\\/][Uu]sers[\\/][\w.-]+|~[A-Za-z_][\w.-]*\//g],
  ["server path", /\/(?:srv|mnt|media|var\/www)\/[\w.-]+/g],
  ["email address", new RegExp(`${USER_AT}${EMAIL_DOMAIN}`, "gi")],
  // An ssh or scp target names a person and a machine: `smk@dragon`, `smk@gpu-box.lan1:/data`, `smk@203.0.113.5`,
  // `smk@[2001:db8::5]`, or `smk@dragon.` ending a sentence. A host that reads as an email domain is left to the
  // pattern above. A placeholder (`<user>@<GPU_HOST>`) has no word character before the @.
  // A package or action spec (`actions/checkout@v4`, `pnpm@9.1.0`, `react@18.x`, `create-vite@latest`) is not a
  // machine, but only when the version or tag is the whole name: more name after it (`-`, `_`, a letter, `.` and a
  // letter or digit) or an scp path (`:` with no space) makes it a host. A prerelease counts as a version only
  // under a known tag (`19.0.0-rc.1`) or as a number after a three-part version (`1.0.0-0`). Four dotted numbers stay a host: that is an IPv4 address
  // (`smk@203.0.113.5`), not a version.
  ["user@host", new RegExp(String.raw`${USER_AT}(?!${EMAIL_DOMAIN})(?!${PACKAGE_VERSION})(?:\[[0-9a-f:.]+\]|[a-z0-9][\w-]*(?:\.[\w-]+)*)`, "gi")],
];

/** The private denylist, from the environment (a CI secret, never committed): one term per line or comma. */
export function denylistFromEnv(env = process.env) {
  return (env.OPSEC_DENYLIST ?? "")
    .split(/[\n,]/)
    .map((term) => term.trim())
    .filter(Boolean);
}

/**
 * Every hit in `text`, as `{ kind, match, line }`. The denylist is matched
 * case-insensitively and its hits never echo the term, so a CI log cannot
 * leak what the secret holds.
 */
export function opsecHits(text, denylist = []) {
  const hits = [];
  const lineOf = (source, index) => source.slice(0, index).split("\n").length;
  for (const [kind, pattern] of PATTERNS) {
    for (const found of text.matchAll(pattern)) hits.push({ kind, match: found[0], line: lineOf(text, found.index) });
  }
  // Match the denylist in the lowercased text. `toLowerCase()` can grow a character (`İ` → `i` + combining
  // dot), so the line and the next search both use that string: an index into it is not an index into `text`.
  const lower = text.toLowerCase();
  for (const term of denylist) {
    const needle = term.toLowerCase();
    if (needle.length === 0) continue;
    let from = 0;
    for (;;) {
      const index = lower.indexOf(needle, from);
      if (index < 0) break;
      hits.push({ kind: "denylisted term", match: "(withheld)", line: lineOf(lower, index) });
      from = index + needle.length;
    }
  }
  return hits.sort((a, b) => a.line - b.line);
}
