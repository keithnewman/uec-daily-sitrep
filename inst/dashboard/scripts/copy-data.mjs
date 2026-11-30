// Copies the pipeline's gold files into public/data/ for local development.
// public/data/ is git-ignored and build-ignored; the deploy job fills
// it from the pipeline's gold-data artifact instead (pipeline.yaml).
import { cpSync, existsSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";

const src = fileURLToPath(new URL("../../../pipeline-data/gold/", import.meta.url));
const dest = fileURLToPath(new URL("../public/data/", import.meta.url));

if (!existsSync(new URL("manifest.json", `file://${src}`))) {
  console.error(
    `No gold files in ${src}\n` +
      "Run the pipeline first, from R: uec.daily.sitrep::run_pipeline()",
  );
  process.exit(1);
}
rmSync(dest, { recursive: true, force: true });
cpSync(src, dest, { recursive: true });
console.log(`Copied ${src} to ${dest}`);
