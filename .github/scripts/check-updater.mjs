// Checks latest.json before the release is published: every platform must be
// there, with the right version and signed by the key whose public half ships in
// the app. Installed copies reject anything else and would stop updating.
//
// Usage: node check-updater.mjs <latest.json> <tauri.conf.json>
import { readFileSync } from "node:fs";

const [manifest, conf] = process.argv.slice(2).map((f) => JSON.parse(readFileSync(f, "utf8")));
const PLATFORMS = ["windows-x86_64", "darwin-aarch64", "darwin-x86_64", "linux-x86_64"];

/** Key id of a minisign key or signature: the 8 bytes after the algorithm. */
const keyId = (b64) => {
  const line = Buffer.from(b64, "base64").toString().split("\n")[1] ?? "";
  return Buffer.from(line, "base64").subarray(2, 10).toString("hex");
};

const errors = [];
if (manifest.version !== conf.version) errors.push(`latest.json has version ${manifest.version}, the app has ${conf.version}`);
for (const p of PLATFORMS) if (!manifest.platforms[p]) errors.push(`${p} is missing from latest.json`);
const expected = keyId(conf.plugins.updater.pubkey);
for (const [name, { signature }] of Object.entries(manifest.platforms))
  if (!expected || keyId(signature) !== expected) errors.push(`${name} is not signed by the key in tauri.conf.json`);

for (const e of errors) console.log(`::error::${e}`);
if (errors.length) process.exit(1);
console.log(`latest.json is valid for ${Object.keys(manifest.platforms).join(", ")}`);
