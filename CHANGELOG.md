# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Interactive SVG architecture diagram (`docs/public/architecture.svg`) with dark/light
  mode support and clickable boxes linking to source files. Embedded in `ARCHITECTURE.md`
  and the new docs home page (`docs/index.md`). (#1114)
- Three-part tutorial: build and monetise a paid AI API on Stellar with Nodal x402
  (`docs/tutorials/paid-ai-api-with-x402.md`). Covers paywalling an Express endpoint,
  OpenAPI discoverability with `x-payment` extension, and earnings monitoring. (#1112)
- Tutorial: give an AI agent a Stellar wallet with spending limits in 10 minutes
  (`docs/tutorials/ai-wallet-with-spending-limits.md`). Full walkthrough with Claude
  Desktop MCP configuration, approval gate demo, and audit log inspection. (#1113)
- VitePress documentation site (`docs/.vitepress/config.ts`) with version selector,
  full-text search, edit-on-GitHub links, and Mermaid diagram support. (#1116)
- `What's New` pages under `docs/releases/` — one per release, generated automatically
  by the new `.github/workflows/docs.yml` CI job. (#1116)
- GitHub Actions docs workflow (`.github/workflows/docs.yml`): builds VitePress on every
  push to `main` and on release tags, auto-generates `What's New in vX.Y.Z` pages from
  CHANGELOG entries, deploys to GitHub Pages. (#1116)
- `docs:dev`, `docs:build`, and `docs:preview` npm scripts for local documentation
  development. (#1116)
- Enhanced documentation for vitest configuration, including detailed explanation of `isolate: true` behavior and coverage thresholds
- Inline comments in `tests/soroban_invoke.test.ts` explaining mock architecture and test isolation patterns
- CHANGELOG.md following Keep a Changelog format for tracking releases and changes

### Fixed

- Quick Start code blocks in README.md — commands are now properly enclosed in fenced code blocks

---

## Versioning & Release Process

When releasing a new version:

1. Choose a version number following [Semantic Versioning](https://semver.org/) (MAJOR.MINOR.PATCH)
2. Create a new section header in this file:
   ```markdown
   ## [X.Y.Z] - YYYY-MM-DD
   ```
3. Move items from **[Unreleased]** to the new section, organized by:
   - **Added** — new features
   - **Changed** — changes in existing functionality
   - **Deprecated** — soon-to-be removed features
   - **Removed** — removed features
   - **Fixed** — bug fixes
   - **Security** — security fixes and improvements
4. At the bottom of the file, add comparison links (example format shown below)
5. Create a Git tag: `git tag -a v[X.Y.Z] -m "Release version X.Y.Z"`
6. Push the tag: `git push origin v[X.Y.Z]`

### Link Format (Bottom of File)

```markdown
[Unreleased]: https://github.com/your-repo/compare/v[latest]...HEAD
[X.Y.Z]: https://github.com/your-repo/releases/tag/v[X.Y.Z]
```

---

## Guidelines

- **Be descriptive**: Use clear, user-facing language. Users should understand what changed and why it matters.
- **Group logically**: Use the six standard section types (Added, Changed, Deprecated, Removed, Fixed, Security).
- **Link to issues/PRs**: Reference issue numbers and pull requests where applicable (e.g., `(#123)`).
- **Date format**: Use ISO 8601 format (YYYY-MM-DD) for release dates.
- **Unreleased section**: Keep the [Unreleased] heading at the top for work-in-progress changes.

---

## Example Entry

```markdown
## [0.2.0] - 2026-02-15

### Added

- X402PaymentTool now validates challenge schema before submission (#45)
- SorobanInvokeTool supports `simulateOnly` mode for dry-run operations (#38)

### Fixed

- Fixed race condition in polling timeout logic for transaction confirmation (#52)
- Corrected memo truncation in X402 nonce derivation (#49)

### Changed

- Increased Soroban RPC polling timeout from 10s to 15s to accommodate slower networks (#51)

### Security

- Updated @stellar/stellar-sdk to v11.4.0 to address XDR parsing vulnerability (#48)
```

---

For questions or feedback on this changelog, see [CONTRIBUTING.md](./CONTRIBUTING.md).
