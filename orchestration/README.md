# Hover Bar — Multi-Agent SWE Orchestration Pack (`v3.2`)

This directory stores the audited, fact-checked, and Hover Bar–customized multi-agent engineering orchestration archive:

- **[`gemini-swe-orchestration-v3_2-hoverbar.zip`](./gemini-swe-orchestration-v3_2-hoverbar.zip)** — Complete `v3.2` source pack (`install/`, `schemas/`, `tests/`, `README.md`, `CHANGES.md`), Hover Bar's declarative [`hoverbar.config.json`] configuration, and a pre-generated, pre-validated `hoverbar-customized/` `.agents/` workspace bundle ready for immediate use.

---

## What Changed From `v3.1` → `v3.2` (Hover Bar Edition)

1. **Primary-Source Documentation & Model Fact-Check (17 Fixes):**
   - Updated Antigravity hooks, rules, plugin schema, plan/quota guidance, and Gemini model references across all 9 documentation files to match official Antigravity and Gemini documentation.
2. **Engine, Hook, Schema & Script Bug Fixes (11 Fixes + 11 New Regression Tests):**
   - **`verify-run.mjs`:** Added multi-runner test summing (`jest/vitest` + `cargo`) with `--sum-runners`, and excluded `target/`, `dist/`, `playwright-report/`, `test-results/`, and `coverage/` from surface hashing.
   - **`finish-gate.mjs`:** Added all 6 missing official `terminationReason` values (`max_invocations`, `max_forced_invocations`, `max_token_budget_exceeded`, `terminal_step_type`, `terminal_custom_hook`, `injected_response`).
   - **`pre-tool-guard.mjs`:** Bare `git push` / `git push origin` on protected branches resolves `HEAD` and enforces `blockMainPush: true`; wired `customEditingRoles` from `extraRoles` / `customAgents`.
   - **`catalog.mjs`, `customize.mjs`, `preflight.mjs`, `orchestrate.config.schema.json`:** Added native `browser-extension` surface auto-detection (`manifests/chrome.json` / `manifest.json` `"manifest_version"`), fixed pnpm v10 `allowBuilds:` false-positive monorepo detection (now requires `packages:`), and added nested `crates/*/Cargo.toml` Rust detection using `--manifest-path`.
   - **`validate-bundle.mjs`, `swe_wave_workflow.py`, `sdk_wave_runner.py`:** Demoted missing optional `version` in minimal native `plugin.json` to a warning; added `REQUIRE_TESTS` guard to workflow fallbacks; restored `enable_sandbox=True, enable_daemons=False` on SDK subagents while keeping `.agents/` readable via `VIEW_FILE`.
   - Verified with **`394 / 394`** Node tests across `64` suites (`0` failures) and **`validate-bundle.mjs`** (`0` errors, `0` warnings).
3. **Bespoke Hover Bar Customization (`hoverbar.config.json` & `hoverbar-customized/`):**
   - Stacks: `typescript-node` + `rust` (`crates/hoverbar-core` WASM + `crates/hoverbar-bridge` native messaging host), `surface: "browser-extension"`, `monorepo: "none"`.
   - Includes a dedicated **`ui-verifier`** Retina `@2x` visual QA agent alongside the 7 core orchestration agents (`collector`, `worker`, `test-author`, `integrator`, `diff-reviewer`, `verifier`, `judge`).
   - Remote-agent safe defaults (`workspace: "inherit"`, strict disjoint file ownership per parallel slice, zero `.github/` CI files).
   - Built-in Hover Bar `security-invariants` gate verifying:
     - Zero `.github/` GitHub Actions CI files
     - Zero `innerHTML` / `outerHTML` / `insertAdjacentHTML` / `setAttribute("style", ...)` in `src/`
     - Strict `px`-only CSS (zero `rem`/`em`) in `src/content/styles.shadow.css`, `src/content/theme-effects.shadow.css`, and `src/options/preview.shadow.css`
     - Zero `url(...)` or `data:image/` in any `.css` under `src/`
     - `#![forbid(unsafe_code)]` present in all 3 `crates/hoverbar-bridge/src/*.rs` files

---

## When to Use This Pack

### Use It For
- **Multi-surface UI/UX or architecture passes** spanning Options (`src/options/`), Popup (`src/popup/`), Welcome (`src/welcome/`), Content Shadow DOM (`src/content/`), and shared modules (`src/shared/`).
- **Cross-stack TypeScript + Rust/WASM/Bridge changes** where build, Clippy (`native` + `wasm32-unknown-unknown`), Vitest, and Playwright MV3 E2E must all be verified together against one commit SHA.
- **High-risk refactors, modularizations, or visual overhauls** that benefit from:
  - A **Plan & Stop** frontier approval round before writing code
  - Disjoint parallel workers with strict file ownership
  - Independent blind multi-lens diff review (`contract-logic`, `accessibility-a11y`, `security-data`, `test-integrity`) via noise-stripped `-U3` review packages
  - Automated `scope-guard.mjs` drift checks and Retina `@2x` Playwright visual verification

### Do Not Use It For
- One-line bug fixes, typo corrections, or single-file tweaks that take 1–2 steps.
- Pure questions or quick read-only codebase lookups.

---

## How to Use It

### Option A — Run From Scratch / Outside the Extension Tree (Recommended)

Unpack the zip into a temporary or session scratch folder so the Hover Bar repository stays free of `.agents/` scaffolding:

```bash
unzip orchestration/gemini-swe-orchestration-v3_2-hoverbar.zip -d /tmp/hb-orch
V32=/tmp/hb-orch/gemini-swe-orchestration-v3_2-hoverbar
SCRIPTS="$V32/hoverbar-customized/.agents/skills/orchestrate/scripts"
CFG="$V32/hoverbar-customized/.agents/orchestrate.config.json"
```

1. **Initialize a run workspace & check environment preflight:**

   ```bash
   node "$SCRIPTS/preflight.mjs" \
     --init --run-id 20261231-my-feature \
     --repo /path/to/hover-bar \
     --config "$CFG"
   ```

2. **Record deterministic verification gates (run each gate against HEAD):**

   ```bash
   RUN_DIR="/path/to/hover-bar/.orchestrate/20261231-my-feature"

   node "$SCRIPTS/verify-run.mjs" --run-dir "$RUN_DIR" --config "$CFG" --name lint -- pnpm run lint
   node "$SCRIPTS/verify-run.mjs" --run-dir "$RUN_DIR" --config "$CFG" --name typecheck -- pnpm run typecheck
   node "$SCRIPTS/verify-run.mjs" --run-dir "$RUN_DIR" --config "$CFG" --name rust-core --require-tests -- cargo test --manifest-path crates/hoverbar-core/Cargo.toml
   node "$SCRIPTS/verify-run.mjs" --run-dir "$RUN_DIR" --config "$CFG" --name rust-bridge --require-tests -- cargo test --manifest-path crates/hoverbar-bridge/Cargo.toml
   node "$SCRIPTS/verify-run.mjs" --run-dir "$RUN_DIR" --config "$CFG" --name clippy-core -- cargo clippy --manifest-path crates/hoverbar-core/Cargo.toml --all-targets -- -D warnings
   node "$SCRIPTS/verify-run.mjs" --run-dir "$RUN_DIR" --config "$CFG" --name clippy-wasm -- cargo clippy --manifest-path crates/hoverbar-core/Cargo.toml --target wasm32-unknown-unknown -- -D warnings
   node "$SCRIPTS/verify-run.mjs" --run-dir "$RUN_DIR" --config "$CFG" --name clippy-bridge -- cargo clippy --manifest-path crates/hoverbar-bridge/Cargo.toml --all-targets -- -D warnings
   node "$SCRIPTS/verify-run.mjs" --run-dir "$RUN_DIR" --config "$CFG" --name build-chrome -- pnpm run build:chrome
   node "$SCRIPTS/verify-run.mjs" --run-dir "$RUN_DIR" --config "$CFG" --name unit-tests --require-tests -- pnpm run test:unit
   node "$SCRIPTS/verify-run.mjs" --run-dir "$RUN_DIR" --config "$CFG" --name e2e-tests --require-tests -- xvfb-run -a pnpm exec playwright test --workers=1
   node "$SCRIPTS/verify-run.mjs" --run-dir "$RUN_DIR" --summary --strict
   ```

3. **Run scope guard & export a noise-stripped `-U3` blind-review package:**

   ```bash
   node "$SCRIPTS/scope-guard.mjs" \
     --repo /path/to/hover-bar \
     --config "$CFG" \
     --base <BASE_SHA> \
     --allow "src/options/**" "tests/**"

   node "$SCRIPTS/verify-run.mjs" \
     --run-dir "$RUN_DIR" \
     --root /path/to/hover-bar \
     --review-package <BASE_SHA>..HEAD
   ```

### Option B — Install Into Local `.agents/` for Auto-Discovery in Antigravity

If you want future Antigravity sessions on a local checkout to load the customized skill, agents, rules, and hooks automatically:

```bash
unzip orchestration/gemini-swe-orchestration-v3_2-hoverbar.zip -d /tmp/hb-orch
cp -r /tmp/hb-orch/gemini-swe-orchestration-v3_2-hoverbar/hoverbar-customized/.agents ./
cp /tmp/hb-orch/gemini-swe-orchestration-v3_2-hoverbar/hoverbar-customized/AGENTS.md ./
```

*(If you prefer not to track `.agents/` or `.orchestrate/` in git, add them to `.git/info/exclude`.)*

### Regenerating or Testing the Orchestration Pack

After editing `hoverbar.config.json` inside the unpacked archive, regenerate and validate the workspace bundle with:

```bash
node "$V32/install/skills/orchestrate/scripts/customize.mjs" \
  --config "$V32/hoverbar.config.json" \
  --out "$V32/hoverbar-customized"

node "$V32/install/skills/orchestrate/scripts/validate-bundle.mjs" --root "$V32"
node "$V32/install/skills/orchestrate/scripts/validate-bundle.mjs" --root "$V32/hoverbar-customized"
node --test "$V32"/tests/*.test.mjs
```

---

## Archive Layout

```text
gemini-swe-orchestration-v3_2-hoverbar/
├── README.md                  # Full v3.2 orchestration guide & architecture
├── CHANGES.md                 # v3.1 -> v3.2 audit, fact-check & bug-fix changelog
├── hoverbar.config.json       # Hover Bar declarative configuration (TS + Rust + MV3)
├── hoverbar-customized/       # Pre-generated, validated Hover Bar .agents/ bundle + AGENTS.md
├── install/                   # Reusable v3.2 source pack (skills, agents, hooks, rules, workflows)
├── schemas/                   # JSON Schema for orchestrate.config.json (incl. browser-extension)
└── tests/                     # 394-test Node verification suite (64 suites)
```
