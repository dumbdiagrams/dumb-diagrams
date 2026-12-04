import { build } from "esbuild";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";

import { repoRoot } from "./lib/example-manifest.mjs";

const root = repoRoot();
const cliPackageRoot = join(root, "packages/cli");
const cliDist = join(cliPackageRoot, "dist");
const editorDist = join(root, "packages/editor/dist");
const standaloneEditor = join(cliDist, "studio");
const packagedExamples = join(cliDist, "templates/examples");
const projectTemplatesSource = join(cliPackageRoot, "templates/project");
const projectTemplatesTarget = join(cliDist, "templates/project");
const entry = join(cliDist, "index.js");
const temporaryEntry = join(cliDist, ".index.standalone.js");

if (!existsSync(entry)) throw new Error("CLI build is missing. Run `pnpm build` before preparing the npm package.");
if (!existsSync(join(editorDist, "index.html"))) {
  throw new Error("Editor build is missing. Run `pnpm build` before preparing the npm package.");
}

await build({
  entryPoints: [entry],
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node24",
  outfile: temporaryEntry,
  sourcemap: false,
  legalComments: "none",
});

// Windows does not replace an existing destination with renameSync. The
// generated bundle is already complete, so remove only the old build output
// immediately before swapping the new one into place.
rmSync(entry, { force: true });
renameSync(temporaryEntry, entry);
cleanupDistArtifacts(cliDist);

rmSync(standaloneEditor, { recursive: true, force: true });
mkdirSync(standaloneEditor, { recursive: true });
cpSync(editorDist, standaloneEditor, { recursive: true });

rmSync(projectTemplatesTarget, { recursive: true, force: true });
copyFiles(projectTemplatesSource, projectTemplatesTarget, [
  "AGENTS.md",
  "CLAUDE.md",
  "GEMINI.md",
  "README.md",
  "preferences.json",
  "diagrams/README.md",
  ".dumbdiagrams/architecture.md",
  ".dumbdiagrams/dgm.md",
  ".dumbdiagrams/instructions.md",
  ".dumbdiagrams/requirements.md",
  ".dumbdiagrams/requirements.schema.json",
  ".dumbdiagrams/requirements.example.json",
  ".dumbdiagrams/preferences.schema.json",
  ".dumbdiagrams/providers/aws.md",
  ".dumbdiagrams/providers/azure.md",
  ".dumbdiagrams/providers/cloud-agnostic.md",
  ".dumbdiagrams/providers/gcp.md",
  ".dumbdiagrams/providers/sap.md",
]);

rmSync(packagedExamples, { recursive: true, force: true });

for (const legalFile of ["LICENSE", "ICON-NOTICES.md"]) {
  const source = join(root, legalFile);
  const packaged = join(cliPackageRoot, legalFile);
  if (!existsSync(packaged) || !readFileSync(source).equals(readFileSync(packaged))) {
    throw new Error(
      `packages/cli/${legalFile} must match the repository ${legalFile}. ` +
        "Update the checked-in package copy before packing.",
    );
  }
}

console.log("Prepared DumbDiagrams package assets:");
console.log(`  CLI:    ${entry} (bundled runtime)`);
console.log(`  Studio: ${standaloneEditor}`);
console.log(`  Templates: ${projectTemplatesTarget}`);

function cleanupDistArtifacts(distDir) {
  for (const fileName of readdirSync(distDir)) {
    if (fileName === "index.js") continue;
    rmSync(join(distDir, fileName), { recursive: true, force: true });
  }
}

function copyFiles(sourceRoot, destinationRoot, files) {
  for (const file of files) {
    const source = join(sourceRoot, file);
    const destination = join(destinationRoot, file);
    mkdirSync(dirname(destination), { recursive: true });
    cpSync(source, destination);
  }
}
