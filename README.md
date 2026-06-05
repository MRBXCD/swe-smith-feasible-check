# Visual SWE Feasibility Check

This repository implements a first-pass experiment for measuring whether Gemini
visual observations help Codex repair UI regressions.

The comparison keeps Codex fixed as the repair agent:

- `codex-only`: issue, logs, source, DOM summary, and accessibility summary.
- `gemini-codex`: the same inputs plus `vision_observation.json`.

The MVP is intentionally synthetic-first. External repositories are optional
and are recorded as qualification failures when they cannot be installed or
captured reliably.

## Commands

```bash
pnpm run doctor
pnpm repos:qualify
pnpm tasks:generate -- --count 30
pnpm tasks:validate
pnpm gemini:parse
pnpm run:baseline -- --mode codex-only --limit 30
pnpm run:baseline -- --mode gemini-codex --limit 30
pnpm report
```

`pnpm doctor` is a package-manager command in pnpm 9, so the project-level
doctor script is exposed as `pnpm run doctor`.

## Local Setup

```bash
corepack prepare pnpm@9.15.9 --activate
pnpm install
PLAYWRIGHT_BROWSERS_PATH=.playwright-browsers pnpm exec playwright install chromium
```

If Chromium system dependencies are missing in WSL2, run:

```bash
pnpm exec playwright install-deps chromium
```

`GEMINI_API_KEY` is required only for `pnpm gemini:parse`.

## Local Gemini Configuration

Put Gemini settings in `local.env` at the project root:

```bash
GEMINI_API_KEY=your_real_key_here
GEMINI_VISION_MODEL=gemini-2.5-flash
```

`local.env` is ignored by git. `pnpm run doctor` and `pnpm gemini:parse`
load it automatically. Exported shell variables still take precedence.

## Codex CLI Note

Codex CLI flags differ across versions. The baseline runner detects whether
`codex exec --full-auto` exists. On newer CLI versions it uses:

```bash
codex exec --sandbox workspace-write --skip-git-repo-check -C <workspace> <prompt>
```

On older CLI versions it adds `--full-auto`. You can override the full command
with `CODEX_EXEC_COMMAND`, or just set `CODEX_MODEL=<model>` to pass `-m`.

## Outputs

```text
data/repos/
data/tasks/
runs/codex-only/
runs/gemini-codex/
results/summary.json
reports/feasible_check.md
```

## Feasibility Criteria

The report marks the experiment feasible if either:

- `gemini-codex pass@1` improves over `codex-only pass@1` by at least 15
  percentage points, or
- at least 5 tasks have explicit evidence that Gemini localization or repair
  hints helped Codex fix the regression.
