// A template that changes needs a new version number, or people who already use
// it can never be told that there is a newer one.
//
//   node tools/check-templates.mjs           checks, and records new versions
//   node tools/check-templates.mjs --check   only checks (GitHub Actions)
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const file = fileURLToPath(new URL("template-versions.json", import.meta.url));
const templates = createRequire(import.meta.url)("../Injector-Extension/templates.js");
const before = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
const problems = [];

const now = Object.fromEntries(
  Object.entries(templates).map(([id, { version, code }]) => {
    const hash = createHash("sha256").update(code).digest("hex").slice(0, 16);
    const old = before[id];
    if (!Number.isInteger(version) || version < 1) problems.push(`"${id}" needs a whole number as version.`);
    else if (old && version < old.version) problems.push(`"${id}" went back from version ${old.version} to ${version}.`);
    else if (old && version === old.version && hash !== old.code) problems.push(`The code of "${id}" changed. Raise its version to ${version + 1} in templates.js.`);
    return [id, { version, code: hash }];
  }),
);

const text = `${JSON.stringify(now, null, 2)}\n`;
if (!problems.length && text !== `${JSON.stringify(before, null, 2)}\n`) {
  if (process.argv.includes("--check")) problems.push("Run 'node tools/check-templates.mjs' and commit tools/template-versions.json.");
  else writeFileSync(file, text);
}

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`${Object.keys(now).length} templates are fine.`);
