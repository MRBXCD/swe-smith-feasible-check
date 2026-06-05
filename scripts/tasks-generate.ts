import path from "node:path";
import {
  emptyDir,
  ensureDir,
  getArgNumber,
  getArgString,
  parseArgs,
  RESULTS_DIR,
  TASKS_DIR,
  writeJson
} from "./lib/common.js";
import {
  mutationForIndex,
  mutationsForSuite,
  type MutationSuite
} from "./lib/definitions.js";
import { materializeTask } from "./lib/tasks.js";

const args = parseArgs();
const count = getArgNumber(args, "count", 30);
const suiteInput = getArgString(args, "suite", "standard");
if (!["standard", "visual-essential", "all"].includes(suiteInput)) {
  throw new Error("--suite must be standard, visual-essential, or all");
}
const suite = suiteInput as MutationSuite;
const selectedMutations = mutationsForSuite(suite);

if (selectedMutations.length === 0) {
  throw new Error(`No mutations found for suite ${suite}`);
}

await emptyDir(TASKS_DIR);
await ensureDir(RESULTS_DIR);

const generated = [];
for (let index = 0; index < count; index += 1) {
  const mutation = mutationForIndex(index, suite);
  console.log(`generating ${index + 1}/${count}: ${mutation.id}`);
  const task = await materializeTask(index, mutation);
  generated.push({
    instance_id: task.manifest.instance_id,
    repo: task.manifest.repo,
    suite: task.manifest.suite,
    bug_type: task.manifest.bug_type,
    diff_ratio: task.comparison.diffRatio
  });
}

await writeJson(path.join(RESULTS_DIR, "task_generation.json"), {
  generated_at: new Date().toISOString(),
  suite,
  count,
  tasks_dir: TASKS_DIR,
  generated
});

console.log(`generated ${generated.length} tasks in ${TASKS_DIR}`);
