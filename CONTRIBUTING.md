# Contributing to Hover Bar

Thank you for your interest in improving **Hover Bar — OnHover Bookmarks Bar**!

## Development Workflow

1. Fork the repository and create a feature branch from `main`.
2. Ensure you have Node.js 22+, pnpm 12+, and Rust with the `wasm32-unknown-unknown` target installed.
3. Before opening a pull request, run the full verification suite and make sure all checks pass with zero warnings:
   ```bash
   pnpm run lint
   pnpm run typecheck
   cargo clippy --manifest-path crates/hoverbar-core/Cargo.toml --all-targets -- -D warnings
   cargo clippy --manifest-path crates/hoverbar-core/Cargo.toml --target wasm32-unknown-unknown -- -D warnings
   pnpm run test
   pnpm run test:e2e
   ```
4. Preserve all security and zero-breakage invariants documented in [`SECURITY.md`](./SECURITY.md) (no `innerHTML`/`eval`, no `web_accessible_resources`, strict `http:`/`https:` URL allowlist, zero external network calls).

---

## Contributor License Grant (Required for All Pull Requests)

Hover Bar is publicly available under the **PolyForm Noncommercial License 1.0.0** ([`LICENSE`](./LICENSE)) and may also be offered or dual-licensed commercially by the project owner (`googlyeyes47`).

By submitting any pull request, patch, issue code snippet, asset, or other contribution ("Contribution") to this repository, you confirm and agree that:

1. **Originality & Authority:** Your Contribution is your original work (or you have the legal right and authority to submit it under these terms) and does not knowingly infringe any third-party copyright, patent, or trade secret.
2. **Broad Dual-Licensing Grant to Maintainer:** You grant `googlyeyes47` (and their successors and assigns) a perpetual, worldwide, non-exclusive, irrevocable, royalty-free, sublicensable, and transferable copyright and patent license to use, reproduce, modify, prepare derivative works of, publicly display, distribute, commercialize, and re-license your Contribution under **any** license terms—including the PolyForm Noncommercial License 1.0.0, future open-source licenses, or proprietary/commercial licenses.
3. **You Keep Your Copyright:** You retain copyright ownership of your own Contribution and remain free to use it elsewhere as you see fit.

If you do not agree to these terms, please do not submit a Contribution to this repository.
