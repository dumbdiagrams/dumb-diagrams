import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "path";
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";

const editorDir = import.meta.dirname;
const { version } = JSON.parse(readFileSync(resolve(editorDir, "../cli/package.json"), "utf8"));

/**
 * Icons are served from a staged copy made when the dev server starts. If the catalog
 * changes while it is running (a pull, a new provider), stage again; otherwise the
 * new entries hot-reload into the palette with broken icons.
 */
function restageCatalogIcons(): Plugin {
  const manifest = resolve(editorDir, "../runtime/src/catalog/generated/manifest.json");
  return {
    name: "restage-catalog-icons",
    apply: "serve",
    configureServer(server) {
      let timer: NodeJS.Timeout | undefined;
      const restage = (file: string) => {
        if (resolve(file) !== manifest) return;
        clearTimeout(timer);
        timer = setTimeout(() => {
          execFile(process.execPath, [resolve(editorDir, "../../scripts/stage-catalog-assets.mjs")], (error) => {
            if (error) server.config.logger.error(`Catalog icons were not staged: ${error.message}`);
            else server.ws.send({ type: "full-reload" });
          });
        }, 300);
      };
      server.watcher.add(manifest);
      server.watcher.on("change", restage).on("add", restage);
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), restageCatalogIcons()],
  define: {
    __DUMB_DIAGRAMS_VERSION__: JSON.stringify(version),
    __DUMB_DIAGRAMS_HOSTED__: JSON.stringify(mode === "hosted"),
  },
  // Relative URLs keep the same asset paths on `/` and `/dumb-diagrams/`.
  base: "./",
  publicDir: resolve(editorDir, "public"),
  build: {
    // The catalog index is an intentional cacheable boundary (~1.6 MB). Keep
    // the warning useful for accidental growth beyond that boundary.
    chunkSizeWarningLimit: 1700,
    rollupOptions: {
      output: {
        // The generated provider index is intentionally large and changes on
        // its own cadence. Keep it cacheable and out of the editor bootstrap
        // chunk so UI fixes do not invalidate a multi-megabyte entry file.
        manualChunks(id) {
          if (id.startsWith(resolve(editorDir, "../runtime/src/catalog"))) return "catalog-index";
          return undefined;
        },
      },
    },
  },
  resolve: {
    alias: {
      "@dumb-diagrams/runtime/core": resolve(editorDir, "../runtime/src/core/index.ts"),
      "@dumb-diagrams/runtime/catalog": resolve(editorDir, "../runtime/src/catalog/index.ts"),
      "@dumb-diagrams/runtime/dsl": resolve(editorDir, "../runtime/src/dsl/index.ts"),
      "@dumb-diagrams/runtime/layout": resolve(editorDir, "../runtime/src/layout/index.ts"),
      "@dumb-diagrams/runtime/render": resolve(editorDir, "../runtime/src/render/browser.ts"),
      "@dumb-diagrams/runtime/route": resolve(editorDir, "../runtime/src/route/index.ts"),
      "@dumb-diagrams/runtime/grammar-aws": resolve(editorDir, "../runtime/src/grammar-aws/index.ts"),
      "@dumb-diagrams/runtime/test-fixtures": resolve(editorDir, "../runtime/test-fixtures.ts"),
    },
  },
  server: {
    port: 5174,
    fs: { allow: ["..", "../.."] },
  },
}));
