import path from "node:path";
import {
  getArgString,
  listTaskManifests,
  parseArgs,
  WORKSPACES_DIR
} from "./lib/common.js";
import { copyBuggyWorkspace, verifyTaskWorkspace } from "./lib/tasks.js";

const args = parseArgs();
const taskId = getArgString(args, "task");
const workspaceArg = getArgString(args, "workspace");
const outArg = getArgString(args, "out");

if (!taskId) {
  throw new Error("Usage: pnpm verify -- --task <instance_id> [--workspace <dir>]");
}

const match = (await listTaskManifests()).find(
  ({ task }) => task.instance_id === taskId
);
if (!match) {
  throw new Error(`Task not found: ${taskId}`);
}

const workspace =
  workspaceArg || path.join(WORKSPACES_DIR, "verify", match.task.instance_id);
if (!workspaceArg) {
  await copyBuggyWorkspace(match.dir, match.task, workspace);
}

const result = await verifyTaskWorkspace(
  match.dir,
  match.task,
  workspace,
  outArg || path.join(workspace, "_verify")
);

console.log(JSON.stringify(result, null, 2));
if (!result.pass) {
  process.exitCode = 1;
}
