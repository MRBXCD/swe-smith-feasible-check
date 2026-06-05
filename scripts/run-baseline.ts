import fs from "node:fs/promises";
import path from "node:path";
import {
  ensureDir,
  getArgNumber,
  getArgString,
  listTaskManifests,
  parseArgs,
  pathExists,
  readJson,
  resolveTaskPath,
  ROOT_DIR,
  RUNS_DIR,
  DEFAULT_CODEX_MODEL,
  runCommand,
  writeJson
} from "./lib/common.js";
import { loadLocalEnv } from "./lib/local-env.js";
import {
  copyBuggyWorkspace,
  runFixtureBuild,
  runFixtureUnit,
  verifyTaskWorkspace
} from "./lib/tasks.js";

await loadLocalEnv();

const args = parseArgs();
const mode = getArgString(args, "mode", "codex-only");
const limit = getArgNumber(args, "limit", 30);
const codexModel = process.env.CODEX_MODEL || DEFAULT_CODEX_MODEL;
if (mode !== "codex-only" && mode !== "gemini-codex") {
  throw new Error("--mode must be codex-only or gemini-codex");
}

function truncate(value: string, length = 9000) {
  return value.length > length
    ? `${value.slice(0, length)}\n\n[truncated ${value.length - length} chars]`
    : value;
}

async function readContextFile(file: string, length = 9000) {
  return truncate(await fs.readFile(file, "utf8"), length);
}

function codexCommand(workspace: string, prompt: string) {
  if (process.env.CODEX_EXEC_COMMAND) {
    const parts = process.env.CODEX_EXEC_COMMAND.split(/\s+/).filter(Boolean);
    return {
      command: parts[0],
      args: [...parts.slice(1), prompt]
    };
  }
  const help = runCommand("codex", ["exec", "--help"], {
    cwd: ROOT_DIR,
    timeoutMs: 20_000
  });
  const args = ["exec"];
  if (codexModel) {
    args.push("-m", codexModel);
  }
  if (`${help.stdout}\n${help.stderr}`.includes("--full-auto")) {
    args.push("--full-auto");
  }
  args.push(
    "--sandbox",
    "workspace-write",
    "--skip-git-repo-check",
    "-C",
    workspace,
    prompt
  );
  return {
    command: "codex",
    args
  };
}

const candidates = await listTaskManifests();
const selected = [];
for (const candidate of candidates) {
  if (mode === "gemini-codex") {
    const visionPath = resolveTaskPath(
      candidate.dir,
      candidate.task.vision_observation
    );
    if (!(await pathExists(visionPath))) {
      continue;
    }
  }
  selected.push(candidate);
  if (selected.length >= limit) {
    break;
  }
}

if (selected.length === 0) {
  throw new Error(
    mode === "gemini-codex"
      ? "No tasks with vision_observation.json found. Run pnpm gemini:parse first."
      : "No tasks found. Run pnpm tasks:generate first."
  );
}

const runRoot = path.join(RUNS_DIR, mode);
await ensureDir(runRoot);
const results = [];

for (const { dir, task } of selected) {
  const taskRunDir = path.join(runRoot, task.instance_id);
  const workspace = path.join(taskRunDir, "workspace");
  const inputDir = path.join(workspace, "_visual_swe_inputs");
  const started = Date.now();
  console.log(`running ${mode} ${task.instance_id}`);

  await copyBuggyWorkspace(dir, task, workspace);
  await ensureDir(inputDir);

  const issue = await readContextFile(resolveTaskPath(dir, task.problem_statement));
  const dom = await readContextFile(resolveTaskPath(dir, task.dom_summary));
  const ax = await readContextFile(resolveTaskPath(dir, task.accessibility_tree));
  const vision =
    mode === "gemini-codex"
      ? await readContextFile(resolveTaskPath(dir, task.vision_observation), 6000)
      : "";

  const context = `# Visual SWE Repair Context

Task: ${task.instance_id}
Repo: ${task.repo}
Route: ${task.route}
Viewport: ${task.viewport.width}x${task.viewport.height}
Bug class: ${task.bug_type}

## Issue

${issue}

## DOM Summary

\`\`\`json
${dom}
\`\`\`

## Accessibility Tree

\`\`\`json
${ax}
\`\`\`

${
  mode === "gemini-codex"
    ? `## Gemini Vision Observation

\`\`\`json
${vision}
\`\`\`
`
    : ""
}

## Repair Rules

- Repair the visual regression with the smallest necessary code change.
- Do not inspect screenshots, gold patches, or task generation code.
- Do not rewrite unrelated components.
- After editing, run build/tests when practical.
`;

  await fs.writeFile(path.join(inputDir, "repair_context.md"), context, "utf8");
  const prompt =
    "Read _visual_swe_inputs/repair_context.md, repair the UI regression in this workspace, and stop after reporting the diff and validation commands you ran.";

  const command = codexCommand(workspace, prompt);
  const codex = runCommand(command.command, command.args, {
    cwd: ROOT_DIR,
    timeoutMs: Number(process.env.CODEX_TIMEOUT_MS || 900_000)
  });
  await writeJson(path.join(taskRunDir, "codex_result.json"), codex);

  const build = await runFixtureBuild(workspace);
  const unit = await runFixtureUnit(workspace);
  const visual = await verifyTaskWorkspace(
    dir,
    task,
    workspace,
    path.join(taskRunDir, "verification")
  );
  const elapsedMs = Date.now() - started;
  const passed = build.status === 0 && unit.status === 0 && visual.pass;

  const result = {
    instance_id: task.instance_id,
    mode,
    codex_model: process.env.CODEX_EXEC_COMMAND ? "custom-command" : codexModel,
    repo: task.repo,
    suite: task.suite ?? "standard",
    bug_type: task.bug_type,
    passed,
    elapsed_ms: elapsedMs,
    codex_status: codex.status,
    build_status: build.status,
    unit_status: unit.status,
    visual,
    codex_stdout_tail: codex.stdout.slice(-6000),
    codex_stderr_tail: codex.stderr.slice(-6000),
    build_tail: `${build.stdout}\n${build.stderr}`.slice(-3000),
    unit_tail: `${unit.stdout}\n${unit.stderr}`.slice(-3000)
  };
  results.push(result);
  await writeJson(path.join(taskRunDir, "result.json"), result);
}

const summary = {
  mode,
  codex_model: process.env.CODEX_EXEC_COMMAND ? "custom-command" : codexModel,
  ran_at: new Date().toISOString(),
  total: results.length,
  passed: results.filter((result) => result.passed).length,
  pass_at_1:
    results.length === 0
      ? 0
      : results.filter((result) => result.passed).length / results.length,
  results
};

await writeJson(path.join(runRoot, "summary.json"), summary);
console.log(
  `${mode} pass@1 ${summary.passed}/${summary.total} = ${summary.pass_at_1.toFixed(3)}`
);
