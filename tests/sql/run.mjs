// Esegue in sequenza tutti i test SQL (tests/sql/*.test.mjs), ognuno in un
// processo separato con il proprio Postgres in-process (PGlite).
import { readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const dir = path.dirname(fileURLToPath(import.meta.url));
const file = readdirSync(dir).filter(f => f.endsWith(".test.mjs")).sort();

let falliti = 0;
for (const f of file) {
  console.log(`\n▶ ${f}`);
  const r = spawnSync(process.execPath, [path.join(dir, f)], { stdio: "inherit" });
  if (r.status !== 0) falliti++;
}
console.log(`\n${file.length - falliti}/${file.length} file di test SQL superati`);
process.exit(falliti ? 1 : 0);
