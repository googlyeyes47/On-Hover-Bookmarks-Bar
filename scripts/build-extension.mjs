import { cpSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build, transformSync } from "esbuild";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ALLOWED_TARGETS = new Set(["chrome", "firefox"]);
const targetArg = process.argv.find((a) => a.startsWith("--target=")) ?? "--target=chrome";
const target = targetArg.slice("--target=".length);
if (!ALLOWED_TARGETS.has(target)) {
  console.error(
    `[hover-bar] Unsupported build target "${target}". Allowed targets: ${[...ALLOWED_TARGETS].join(", ")}`,
  );
  process.exit(1);
}
const outDir = resolve(root, "dist", target);

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

// Minify Shadow DOM CSS at build time via esbuild so content.js has zero CSS whitespace bloat
const minifyCssStringPlugin = {
  name: "minify-css-string",
  setup(pluginBuild) {
    pluginBuild.onLoad({ filter: /\.shadow\.css$/ }, (args) => {
      const rawCss = readFileSync(args.path, "utf8");
      const { code } = transformSync(rawCss, { loader: "css", minify: true });
      return {
        contents: `export default ${JSON.stringify(code.trim())};`,
        loader: "js",
      };
    });
  },
};

const common = {
  bundle: true,
  minify: true,
  sourcemap: false,
  target: "es2022",
  logLevel: "info",
  plugins: [minifyCssStringPlugin],
  define: {
    __BROWSER_TARGET__: JSON.stringify(target),
  },
};

// 1. Content script: zero-dep single IIFE bundle for minimal per-tab memory
await build({
  ...common,
  entryPoints: [resolve(root, "src/content/index.ts")],
  outfile: resolve(outDir, "content.js"),
  format: "iife",
});

// 2. Background service worker (Chrome MV3 ESM)
await build({
  ...common,
  entryPoints: [resolve(root, "src/background/index.ts")],
  outfile: resolve(outDir, "background.js"),
  format: "esm",
});

// 3. Extension pages: popup, options, welcome, offscreen (ESM code-splitting deduplicates shared modules across pages!)
await build({
  ...common,
  entryPoints: {
    popup: resolve(root, "src/popup/popup.ts"),
    options: resolve(root, "src/options/options.ts"),
    welcome: resolve(root, "src/welcome/welcome.ts"),
    offscreen: resolve(root, "src/offscreen/offscreen.ts"),
  },
  outdir: outDir,
  format: "esm",
  splitting: true,
  chunkNames: "chunks/[name]-[hash]",
});

for (const [srcRel, dstRel] of [
  ["src/popup/popup.html", "popup.html"],
  ["src/options/options.html", "options.html"],
  ["src/welcome/welcome.html", "welcome.html"],
  ["src/offscreen/offscreen.html", "offscreen.html"],
  [`manifests/${target}.json`, "manifest.json"],
]) {
  cpSync(resolve(root, srcRel), resolve(outDir, dstRel));
}

for (const [srcRel, dstRel] of [
  ["src/popup/popup.css", "popup.css"],
  ["src/options/options.css", "options.css"],
  ["src/welcome/welcome.css", "welcome.css"],
]) {
  const rawCss = readFileSync(resolve(root, srcRel), "utf8");
  const { code } = transformSync(rawCss, { loader: "css", minify: true });
  writeFileSync(resolve(outDir, dstRel), code.trim());
}

cpSync(resolve(root, "public/icons"), resolve(outDir, "icons"), { recursive: true });
cpSync(resolve(root, "public/wasm"), resolve(outDir, "wasm"), { recursive: true });

const contentKb = (statSync(resolve(outDir, "content.js")).size / 1024).toFixed(1);
const bgKb = (statSync(resolve(outDir, "background.js")).size / 1024).toFixed(1);
const welcomeKb = (statSync(resolve(outDir, "welcome.js")).size / 1024).toFixed(1);
const wasmKb = (statSync(resolve(outDir, "wasm/hoverbar_core.wasm")).size / 1024).toFixed(1);
console.log(
  `[hover-bar] Built ${target} extension -> dist/${target} (content.js: ${contentKb} KB, background.js: ${bgKb} KB, welcome.js: ${welcomeKb} KB, wasm: ${wasmKb} KB)`,
);
