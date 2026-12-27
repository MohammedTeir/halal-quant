import { createHash } from "node:crypto";
import { access, readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const outDir = path.join(root, "out");

async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await walk(full)));
    else files.push(full);
  }
  return files;
}

const files = await walk(outDir);
const htmlFiles = files.filter((f) => f.endsWith(".html"));
const jsFiles = files.filter((f) => f.endsWith(".js"));
const woffFiles = files.filter((f) => f.endsWith(".woff2"));

await access(path.join(outDir, "favicon.ico"));
await access(path.join(outDir, "icon.svg"));

if (woffFiles.length === 0) {
  throw new Error("Expected self-hosted .woff2 fonts in out/_next/static/media");
}

const forbidden = ["fonts.googleapis.com", "fonts.gstatic.com", "unpkg.com", "cdn.jsdelivr.net", "verify_history"];
for (const file of [...htmlFiles, ...jsFiles]) {
  const text = await readFile(file, "utf8");
  for (const needle of forbidden) {
    if (text.includes(needle)) {
      throw new Error(`Forbidden reference "${needle}" found in ${path.relative(outDir, file)}`);
    }
  }
}

const inlineHashes = new Set();
const scriptRe = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi;
for (const file of htmlFiles) {
  const html = await readFile(file, "utf8");
  let match;
  while ((match = scriptRe.exec(html)) !== null) {
    const body = match[1];
    if (!body) continue;
    inlineHashes.add("sha256-" + createHash("sha256").update(body).digest("base64"));
  }
}

console.log(
  JSON.stringify(
    {
      htmlPages: htmlFiles.length,
      woff2Fonts: woffFiles.length,
      uniqueInlineScriptHashes: inlineHashes.size,
      inlineHashes: Array.from(inlineHashes).sort(),
    },
    null,
    2,
  ),
);
