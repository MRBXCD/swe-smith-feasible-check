import path from "node:path";
import {
  ensureDir,
  listTaskManifests,
  resolveTaskPath,
  RESULTS_DIR,
  WORKSPACES_DIR,
  writeJson
} from "./lib/common.js";
import {
  applyPatch,
  copyBuggyWorkspace,
  runFixtureBuild,
  runFixtureUnit,
  verifyTaskWorkspace
} from "./lib/tasks.js";

const manifests = await listTaskManifests();
if (manifests.length === 0) {
  throw new Error("No tasks found. Run pnpm tasks:generate first.");
}

await ensureDir(RESULTS_DIR);
const results = [];
let failures = 0;

for (const { dir, task } of manifests) {
  const workspace = path.join(WORKSPACES_DIR, "validate", task.instance_id);
  const verifyBugDir = path.join(workspace, "_verify_bug");
  const verifyGoldDir = path.join(workspace, "_verify_gold");

  console.log(`validating ${task.instance_id}`);
  await copyBuggyWorkspace(dir, task, workspace);
  const bugVerification = await verifyTaskWorkspace(
    dir,
    task,
    workspace,
    verifyBugDir
  );

  await applyPatch(workspace, resolveTaskPath(dir, task.gold_fix_patch));
  const goldVerification = await verifyTaskWorkspace(
    dir,
    task,
    workspace,
    verifyGoldDir
  );
  const build = await runFixtureBuild(workspace);
  const unit = await runFixtureUnit(workspace);

  const passed =
    !bugVerification.pass &&
    goldVerification.pass &&
    build.status === 0 &&
    unit.status === 0;
  if (!passed) {
    failures += 1;
  }

  results.push({
    instance_id: task.instance_id,
    repo: task.repo,
    bug_type: task.bug_type,
    passed,
    bug_verification: bugVerification,
    gold_verification: goldVerification,
    build_status: build.status,
    unit_status: unit.status,
    build_tail: `${build.stdout}\n${build.stderr}`.slice(-3000),
    unit_tail: `${unit.stdout}\n${unit.stderr}`.slice(-3000)
  });
}

await writeJson(path.join(RESULTS_DIR, "task_validation.json"), {
  validated_at: new Date().toISOString(),
  total: results.length,
  passed: results.filter((result) => result.passed).length,
  failed: failures,
  results
});

if (failures > 0) {
  process.exitCode = 1;
}
