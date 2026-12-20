import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const crateDir = resolve(root, "crates/hoverbar-core");
const outDir = resolve(root, "public/wasm");
const outFile = resolve(outDir, "hoverbar_core.wasm");

const rustFlags = [
  process.env.RUSTFLAGS ?? "",
  "-C target-feature=+bulk-memory,+mutable-globals,+nontrapping-fptoint,+sign-ext",
  "-C link-arg=-zstack-size=32768",
]
  .filter(Boolean)
  .join(" ");

execFileSync(
  "cargo",
  [
    "build",
    "--release",
    "--target",
    "wasm32-unknown-unknown",
    "--manifest-path",
    resolve(crateDir, "Cargo.toml"),
  ],
  {
    stdio: "inherit",
    cwd: root,
    env: { ...process.env, RUSTFLAGS: rustFlags },
  },
);

const builtWasm = resolve(crateDir, "target/wasm32-unknown-unknown/release/hoverbar_core.wasm");

mkdirSync(outDir, { recursive: true });
copyFileSync(builtWasm, outFile);

// Optional extra ~15-25% shrink when wasm-opt (binaryen) is installed
const wasmOptCheck = spawnSync("wasm-opt", ["--version"], { stdio: "ignore" });
if (wasmOptCheck.status === 0) {
  execFileSync(
    "wasm-opt",
    [
      "-Oz",
      "--enable-bulk-memory",
      "--enable-mutable-globals",
      "--enable-nontrapping-float-to-int",
      "--enable-sign-ext",
      outFile,
      "-o",
      outFile,
    ],
    { stdio: "inherit", cwd: root },
  );
}

const sizeKb = (statSync(outFile).size / 1024).toFixed(1);
console.log(`[hover-bar] Built Rust WASM engine -> public/wasm/hoverbar_core.wasm (${sizeKb} KB)`);
