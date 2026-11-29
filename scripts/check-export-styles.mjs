import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const staticDir = join(process.cwd(), "out", "_next", "static");

function cssFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return cssFiles(path);
    return entry.name.endsWith(".css") ? [path] : [];
  });
}

const css = cssFiles(staticDir)
  .map((path) => readFileSync(path, "utf8"))
  .join("\n");

for (const utility of ["flex", "grid", "text-5xl"]) {
  if (!new RegExp(`\\.${utility}\\s*\\{`).test(css)) {
    throw new Error(`Missing Tailwind utility .${utility} in exported CSS`);
  }
}

console.log("Exported CSS includes the dashboard layout utilities.");
