// Writes out/THIRD-PARTY-NOTICES.txt with the licence texts of all production dependencies.
import { execFileSync } from "node:child_process";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const groups = JSON.parse(execFileSync("pnpm", ["licenses", "list", "--prod", "--json"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }));
const packages = Object.values(groups).flat().sort((a, b) => a.name.localeCompare(b.name));
const parts = ["Хитни бележник includes the following third-party software and fonts.\n"];
for (const pkg of packages) {
  const dir = pkg.paths?.[0];
  let text = "";
  if (dir) {
    // Every licence file plus any NOTICE file: Apache-2.0 section 4(d) requires keeping NOTICE texts.
    const files = (await readdir(dir)).filter((name) => /^(licen[cs]e|copying|notice|ofl)([.-]|$)/i.test(name)).sort();
    const texts = [];
    for (const file of files) texts.push((files.length > 1 ? `[${file}]\n` : "") + (await readFile(join(dir, file), "utf8")).trim());
    text = texts.join("\n\n");
  }
  parts.push([`${pkg.name} ${pkg.versions.join(", ")}`, `License: ${pkg.license}`, pkg.homepage ? `Homepage: ${pkg.homepage}` : "", "", text || "(licence text not included in the package; see the homepage)"].filter((line, i) => line || i > 2).join("\n"));
}
// Code that the framework inlines into the shipped bundle without a package of its own.
const bundled = [
  { name: "core-js 3.38.1 (inlined in the Next.js polyfills)", license: "MIT", file: "scripts/notices/core-js-3.38.1-LICENSE" },
  { name: "whatwg-fetch (inlined in the Next.js polyfills)", license: "MIT", file: "scripts/notices/whatwg-fetch-LICENSE" },
  { name: "object-assign 4.1.1 (inlined in the Next.js polyfills)", license: "MIT", file: "scripts/notices/object-assign-4.1.1-LICENSE" },
  { name: "process (browser shim inlined by Next.js)", license: "MIT", file: "scripts/notices/process-LICENSE" },
  { name: "tailwindcss 4.3.5 (Preflight base styles in the stylesheet)", license: "MIT", file: "scripts/notices/tailwindcss-4.3.5-LICENSE" },
  { name: "modern-normalize (basis of Tailwind Preflight)", license: "MIT", file: "scripts/notices/modern-normalize-LICENSE" },
  { name: "safari-14-idb-fix 3.0.0 (bundled inside Dexie), Copyright Jake Archibald", license: "Apache-2.0", file: "scripts/notices/safari-14-idb-fix-LICENSE" },
];
for (const item of bundled) {
  parts.push([item.name, `License: ${item.license}`, "", (await readFile(item.file, "utf8")).trim()].join("\n"));
}
await writeFile(join("out", "THIRD-PARTY-NOTICES.txt"), parts.join("\n\n" + "-".repeat(72) + "\n\n") + "\n");
console.log(`third-party notices: ${packages.length} packages`);
