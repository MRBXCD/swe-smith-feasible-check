import fs from "node:fs/promises";
import path from "node:path";
import {
  ensureDir,
  listTaskManifests,
  pathExists,
  readJson,
  REPORTS_DIR,
  RESULTS_DIR,
  RUNS_DIR,
  writeJson
} from "./lib/common.js";

type BaselineResult = {
  instance_id: string;
  mode: string;
  repo: string;
  bug_type: string;
  passed: boolean;
  elapsed_ms: number;
};

type BaselineSummary = {
  mode: string;
  total: number;
  passed: number;
  pass_at_1: number;
  results: BaselineResult[];
};

async function maybeRead<T>(file: string): Promise<T | null> {
  return (await pathExists(file)) ? readJson<T>(file) : null;
}

function percent(value: number) {
  return `${(value * 100).toFixed(1)}%`;
}

function breakdown(results: BaselineResult[], key: "repo" | "bug_type") {
  const map = new Map<string, { total: number; passed: number }>();
  for (const result of results) {
    const bucket = map.get(result[key]) ?? { total: 0, passed: 0 };
    bucket.total += 1;
    bucket.passed += result.passed ? 1 : 0;
    map.set(result[key], bucket);
  }
  return Array.from(map.entries()).map(([name, value]) => ({
    name,
    total: value.total,
    passed: value.passed,
    pass_at_1: value.total === 0 ? 0 : value.passed / value.total
  }));
}

const codexOnly = await maybeRead<BaselineSummary>(
  path.join(RUNS_DIR, "codex-only", "summary.json")
);
const geminiCodex = await maybeRead<BaselineSummary>(
  path.join(RUNS_DIR, "gemini-codex", "summary.json")
);
const tasks = await listTaskManifests();
const validation = await maybeRead(path.join(RESULTS_DIR, "task_validation.json"));
const generation = await maybeRead(path.join(RESULTS_DIR, "task_generation.json"));

const codexRate = codexOnly?.pass_at_1 ?? 0;
const geminiRate = geminiCodex?.pass_at_1 ?? 0;
const improvement = geminiRate - codexRate;

const codexById = new Map(
  codexOnly?.results.map((result) => [result.instance_id, result]) ?? []
);
const geminiById = new Map(
  geminiCodex?.results.map((result) => [result.instance_id, result]) ?? []
);
const helped = [];
const unhelpful = [];
for (const task of tasks) {
  const base = codexById.get(task.task.instance_id);
  const gemini = geminiById.get(task.task.instance_id);
  if (!base || !gemini) {
    continue;
  }
  if (!base.passed && gemini.passed) {
    helped.push(task.task.instance_id);
  } else if (!gemini.passed || base.passed === gemini.passed) {
    unhelpful.push(task.task.instance_id);
  }
}

const feasible = improvement >= 0.15 || helped.length >= 5;

const summary = {
  generated_at: new Date().toISOString(),
  task_count: tasks.length,
  codex_only: codexOnly,
  gemini_codex: geminiCodex,
  improvement_pp: improvement * 100,
  helped_cases: helped,
  unhelpful_cases: unhelpful,
  feasible,
  validation,
  generation,
  breakdowns: {
    codex_only_by_repo: codexOnly ? breakdown(codexOnly.results, "repo") : [],
    gemini_codex_by_repo: geminiCodex
      ? breakdown(geminiCodex.results, "repo")
      : [],
    codex_only_by_bug_type: codexOnly
      ? breakdown(codexOnly.results, "bug_type")
      : [],
    gemini_codex_by_bug_type: geminiCodex
      ? breakdown(geminiCodex.results, "bug_type")
      : []
  }
};

await ensureDir(RESULTS_DIR);
await ensureDir(REPORTS_DIR);
await writeJson(path.join(RESULTS_DIR, "summary.json"), summary);

const report = `# Visual SWE Feasibility Report

Generated: ${summary.generated_at}

## Task Generation

- Tasks found: ${tasks.length}
- Generation result: ${generation ? "available" : "missing"}
- Validation result: ${validation ? "available" : "missing"}

## Baseline Results

| Mode | Passed | Total | pass@1 |
| --- | ---: | ---: | ---: |
| codex-only | ${codexOnly?.passed ?? 0} | ${codexOnly?.total ?? 0} | ${percent(codexRate)} |
| gemini-codex | ${geminiCodex?.passed ?? 0} | ${geminiCodex?.total ?? 0} | ${percent(geminiRate)} |

Improvement: ${(improvement * 100).toFixed(1)} percentage points.

## Per Repo Breakdown

${summary.breakdowns.gemini_codex_by_repo
  .map(
    (item) =>
      `- ${item.name}: ${item.passed}/${item.total} (${percent(item.pass_at_1)})`
  )
  .join("\n") || "- No gemini-codex run data yet."}

## Per Bug Class Breakdown

${summary.breakdowns.gemini_codex_by_bug_type
  .map(
    (item) =>
      `- ${item.name}: ${item.passed}/${item.total} (${percent(item.pass_at_1)})`
  )
  .join("\n") || "- No gemini-codex run data yet."}

## Gemini Helped Cases

${helped.slice(0, 3).map((id) => `- ${id}`).join("\n") || "- None recorded yet."}

## Gemini Misleading Or Unhelpful Cases

${unhelpful.slice(0, 3).map((id) => `- ${id}`).join("\n") || "- None recorded yet."}

## Cost Estimate

Gemini cost is not estimated until parser responses are available. Add per-call
usage metadata here if the provider response includes it.

## Feasibility Decision

${feasible ? "Feasible by the configured criteria." : "Not feasible yet, or insufficient run data."}

## Next Steps

- Expand synthetic task count and inspect low-diff mutations.
- Add a real repository once clone/install is authorized.
- Add a Codex-direct-vision baseline after the text-only comparison is stable.
- Persist token and cost metadata when providers expose it.
`;

await fs.writeFile(path.join(REPORTS_DIR, "feasible_check.md"), report, "utf8");
console.log(`wrote ${path.join(REPORTS_DIR, "feasible_check.md")}`);
