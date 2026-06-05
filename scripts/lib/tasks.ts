import fs from "node:fs/promises";
import path from "node:path";
import { build as viteBuild } from "vite";
import { startVitest } from "vitest/node";
import {
  type CommandResult,
  copyDir,
  ensureDir,
  fixtureDir,
  relativeToTask,
  resolveTaskPath,
  runChecked,
  runCommand,
  stableSourceCommit,
  TASKS_DIR,
  TMP_DIR,
  type TaskManifest
} from "./common.js";
import { capturePage, compareScreenshots } from "./browser.js";
import { type Mutation } from "./definitions.js";

export type VerificationResult = {
  pass: boolean;
  comparison?: {
    diffPixels: number;
    diffRatio: number;
    width: number;
    height: number;
  };
  error?: string;
};

export async function mutateFile(
  repoDir: string,
  mutation: Mutation,
  direction: "bug" | "fix"
) {
  const file = path.join(repoDir, mutation.file);
  const original = await fs.readFile(file, "utf8");
  const find = direction === "bug" ? mutation.find : mutation.replace;
  const replace = direction === "bug" ? mutation.replace : mutation.find;
  if (!original.includes(find)) {
    throw new Error(
      `Mutation ${mutation.id} could not find target text in ${file}`
    );
  }
  await fs.writeFile(file, original.replace(find, replace), "utf8");
}

async function initGitIndex(repoDir: string) {
  runChecked("git", ["init"], { cwd: repoDir });
  runChecked("git", ["add", "."], { cwd: repoDir });
}

async function gitDiff(repoDir: string) {
  const result = runCommand("git", ["diff", "--", "."], { cwd: repoDir });
  if (result.status !== 0) {
    throw new Error(`git diff failed:\n${result.stdout}\n${result.stderr}`);
  }
  if (!result.stdout.trim()) {
    throw new Error(`Mutation produced an empty patch in ${repoDir}`);
  }
  return result.stdout;
}

export async function generatePatches(
  instanceId: string,
  mutation: Mutation,
  outputDir: string
) {
  const tempRepo = path.join(TMP_DIR, "patches", instanceId);
  await copyDir(fixtureDir(mutation.repo), tempRepo);
  await initGitIndex(tempRepo);

  await mutateFile(tempRepo, mutation, "bug");
  const bugPatch = await gitDiff(tempRepo);
  runChecked("git", ["add", "."], { cwd: tempRepo });

  await mutateFile(tempRepo, mutation, "fix");
  const goldPatch = await gitDiff(tempRepo);

  const bugPatchPath = path.join(outputDir, "patches", "bug.patch");
  const goldPatchPath = path.join(outputDir, "patches", "gold_fix.patch");
  await ensureDir(path.dirname(bugPatchPath));
  await fs.writeFile(bugPatchPath, bugPatch, "utf8");
  await fs.writeFile(goldPatchPath, goldPatch, "utf8");

  return { bugPatchPath, goldPatchPath };
}

export async function applyPatch(repoDir: string, patchFile: string) {
  runChecked("git", ["apply", "--whitespace=nowarn", patchFile], {
    cwd: repoDir
  });
}

function issueMarkdown(mutation: Mutation, manifest: Pick<TaskManifest, "instance_id" | "route" | "viewport">) {
  return `# ${mutation.title}

## Problem

${mutation.issue}

## Reproduction

- Route: \`${manifest.route}\`
- Viewport: \`${manifest.viewport.width}x${manifest.viewport.height}\`
- Task: \`${manifest.instance_id}\`

## Expected

The affected UI region should match the clean fixture rendering for this route
and viewport while preserving build and unit test behavior.

## Constraints

- Make the smallest repair needed for this visual regression.
- Do not rewrite unrelated components.
- Do not inspect hidden verifier implementation details.
`;
}

export async function materializeTask(index: number, mutation: Mutation) {
  const sourceCommit = await stableSourceCommit(mutation.repo);
  const serial = String(index + 1).padStart(4, "0");
  const instanceId = `${mutation.repo}.${mutation.bugType}.${serial}`;
  const dir = path.join(TASKS_DIR, instanceId);
  const artifactsDir = path.join(dir, "artifacts");
  const expectedPath = path.join(artifactsDir, "expected.png");
  const observedPath = path.join(artifactsDir, "observed.png");
  const diffPath = path.join(artifactsDir, "diff.png");
  const domSummaryPath = path.join(artifactsDir, "dom_summary.json");
  const accessibilityTreePath = path.join(
    artifactsDir,
    "accessibility_tree.json"
  );
  const visionPath = path.join(artifactsDir, "vision_observation.json");

  await fs.rm(dir, { force: true, recursive: true });
  await ensureDir(artifactsDir);

  const expectedWorkspace = path.join(TMP_DIR, "generate", instanceId, "clean");
  const observedWorkspace = path.join(TMP_DIR, "generate", instanceId, "bug");
  await copyDir(fixtureDir(mutation.repo), expectedWorkspace);
  await copyDir(fixtureDir(mutation.repo), observedWorkspace);

  await capturePage({
    repoDir: expectedWorkspace,
    route: mutation.route,
    viewport: mutation.viewport,
    screenshotPath: expectedPath
  });

  await mutateFile(observedWorkspace, mutation, "bug");
  await capturePage({
    repoDir: observedWorkspace,
    route: mutation.route,
    viewport: mutation.viewport,
    screenshotPath: observedPath,
    domSummaryPath,
    accessibilityTreePath
  });

  const comparison = await compareScreenshots(
    expectedPath,
    observedPath,
    diffPath
  );
  if (comparison.diffRatio < 0.0002) {
    throw new Error(
      `Mutation ${mutation.id} produced too little visual difference: ${comparison.diffRatio}`
    );
  }
  const maxDiffRatio = Math.max(
    0.00005,
    Math.min(mutation.maxDiffRatio ?? 0.006, comparison.diffRatio * 0.35)
  );

  const { bugPatchPath, goldPatchPath } = await generatePatches(
    instanceId,
    mutation,
    dir
  );

  const manifest: TaskManifest = {
    repo: mutation.repo,
    instance_id: instanceId,
    source_commit: sourceCommit,
    suite: mutation.suite ?? "standard",
    bug_type: mutation.bugType,
    route: mutation.route,
    viewport: mutation.viewport,
    bug_patch: relativeToTask(dir, bugPatchPath),
    gold_fix_patch: relativeToTask(dir, goldPatchPath),
    problem_statement: "issue.md",
    FAIL_TO_PASS: [mutation.failToPass],
    PASS_TO_PASS: mutation.passToPass,
    created_at: new Date().toISOString(),
    observed_screenshot: relativeToTask(dir, observedPath),
    expected_screenshot: relativeToTask(dir, expectedPath),
    diff_screenshot: relativeToTask(dir, diffPath),
    accessibility_tree: relativeToTask(dir, accessibilityTreePath),
    dom_summary: relativeToTask(dir, domSummaryPath),
    vision_observation: relativeToTask(dir, visionPath),
    max_diff_ratio: maxDiffRatio
  };

  await fs.writeFile(path.join(dir, "issue.md"), issueMarkdown(mutation, manifest), "utf8");
  await fs.writeFile(
    path.join(dir, "task.json"),
    `${JSON.stringify(manifest, null, 2)}\n`,
    "utf8"
  );

  return { dir, manifest, comparison };
}

export async function copyBuggyWorkspace(
  taskDirPath: string,
  task: TaskManifest,
  workspaceDir: string
) {
  await copyDir(fixtureDir(task.repo), workspaceDir);
  await applyPatch(workspaceDir, resolveTaskPath(taskDirPath, task.bug_patch));
}

export async function verifyTaskWorkspace(
  taskDirPath: string,
  task: TaskManifest,
  workspaceDir: string,
  outputDir: string
): Promise<VerificationResult> {
  try {
    await ensureDir(outputDir);
    const actualPath = path.join(outputDir, "actual.png");
    const diffPath = path.join(outputDir, "diff.png");
    await capturePage({
      repoDir: workspaceDir,
      route: task.route,
      viewport: task.viewport,
      screenshotPath: actualPath
    });
    const comparison = await compareScreenshots(
      resolveTaskPath(taskDirPath, task.expected_screenshot),
      actualPath,
      diffPath
    );
    return {
      pass: comparison.diffRatio <= task.max_diff_ratio,
      comparison
    };
  } catch (error) {
    return {
      pass: false,
      error: error instanceof Error ? error.message : String(error)
    };
  }
}

export async function runFixtureBuild(repoDir: string): Promise<CommandResult> {
  try {
    await viteBuild({
      clearScreen: false,
      logLevel: "silent",
      root: repoDir
    });
    return {
      command: "vite.build",
      args: [repoDir],
      cwd: repoDir,
      status: 0,
      stdout: "vite build completed",
      stderr: ""
    };
  } catch (error) {
    return {
      command: "vite.build",
      args: [repoDir],
      cwd: repoDir,
      status: 1,
      stdout: "",
      stderr: error instanceof Error ? error.message : String(error)
    };
  }
}

export async function runFixtureUnit(repoDir: string): Promise<CommandResult> {
  let vitest: Awaited<ReturnType<typeof startVitest>> | undefined;
  try {
    vitest = await startVitest(
      "test",
      [],
      {
        reporters: ["dot"],
        root: repoDir,
        run: true,
        watch: false
      },
      undefined,
      {
        stdout: process.stdout,
        stderr: process.stderr
      }
    );
    const failed = vitest.state.getCountOfFailedTests();
    return {
      command: "vitest.startVitest",
      args: [repoDir],
      cwd: repoDir,
      status: failed === 0 ? 0 : 1,
      stdout: `failed_tests=${failed}`,
      stderr: ""
    };
  } catch (error) {
    return {
      command: "vitest.startVitest",
      args: [repoDir],
      cwd: repoDir,
      status: 1,
      stdout: "",
      stderr: error instanceof Error ? error.message : String(error)
    };
  } finally {
    await vitest?.close();
  }
}
