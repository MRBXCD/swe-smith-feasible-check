import { spawn, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

export const ROOT_DIR = path.resolve(here, "../..");
export const FIXTURES_DIR = path.join(ROOT_DIR, "fixtures");
export const DATA_DIR = path.join(ROOT_DIR, "data");
export const TASKS_DIR = path.join(DATA_DIR, "tasks");
export const REPOS_DIR = path.join(DATA_DIR, "repos");
export const TMP_DIR = path.join(DATA_DIR, "tmp");
export const WORKSPACES_DIR = path.join(DATA_DIR, "workspaces");
export const RUNS_DIR = path.join(ROOT_DIR, "runs");
export const RESULTS_DIR = path.join(ROOT_DIR, "results");
export const REPORTS_DIR = path.join(ROOT_DIR, "reports");
export const DEFAULT_CODEX_MODEL = "gpt-5.1-codex-mini";

export type Viewport = {
  width: number;
  height: number;
};

export type TaskManifest = {
  repo: string;
  instance_id: string;
  source_commit: string;
  suite?: string;
  bug_type: string;
  route: string;
  viewport: Viewport;
  bug_patch: string;
  gold_fix_patch: string;
  problem_statement: string;
  FAIL_TO_PASS: string[];
  PASS_TO_PASS: string[];
  created_at: string;
  observed_screenshot: string;
  expected_screenshot: string;
  diff_screenshot: string;
  accessibility_tree: string;
  dom_summary: string;
  vision_observation: string;
  max_diff_ratio: number;
};

export type CommandResult = {
  command: string;
  args: string[];
  cwd: string;
  status: number | null;
  stdout: string;
  stderr: string;
};

export function parseArgs(argv = process.argv.slice(2)) {
  const args = new Map<string, string | boolean>();
  for (let index = 0; index < argv.length; index += 1) {
    const item = argv[index];
    if (!item.startsWith("--")) {
      continue;
    }
    const stripped = item.slice(2);
    const [key, inlineValue] = stripped.split("=", 2);
    if (inlineValue !== undefined) {
      args.set(key, inlineValue);
      continue;
    }
    const next = argv[index + 1];
    if (next && !next.startsWith("--")) {
      args.set(key, next);
      index += 1;
    } else {
      args.set(key, true);
    }
  }
  return args;
}

export function getArgString(
  args: Map<string, string | boolean>,
  key: string,
  fallback = ""
) {
  const value = args.get(key);
  return typeof value === "string" ? value : fallback;
}

export function getArgNumber(
  args: Map<string, string | boolean>,
  key: string,
  fallback: number
) {
  const value = args.get(key);
  if (typeof value !== "string") {
    return fallback;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export async function ensureDir(dir: string) {
  await fs.mkdir(dir, { recursive: true });
}

export async function removeIfExists(target: string) {
  await fs.rm(target, { force: true, recursive: true });
}

export async function emptyDir(dir: string) {
  await removeIfExists(dir);
  await ensureDir(dir);
}

export async function copyDir(source: string, target: string) {
  await removeIfExists(target);
  await fs.cp(source, target, {
    recursive: true,
    filter: (from) => !from.includes(`${path.sep}node_modules${path.sep}`)
  });
}

export async function readJson<T>(file: string): Promise<T> {
  return JSON.parse(await fs.readFile(file, "utf8")) as T;
}

export async function writeJson(file: string, value: unknown) {
  await ensureDir(path.dirname(file));
  await fs.writeFile(file, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

export async function writeText(file: string, value: string) {
  await ensureDir(path.dirname(file));
  await fs.writeFile(file, value, "utf8");
}

export async function pathExists(target: string) {
  try {
    await fs.access(target);
    return true;
  } catch {
    return false;
  }
}

export function fixtureDir(repoId: string) {
  return path.join(FIXTURES_DIR, repoId);
}

export function taskDir(instanceId: string) {
  return path.join(TASKS_DIR, instanceId);
}

export function taskFile(instanceId: string) {
  return path.join(taskDir(instanceId), "task.json");
}

export function runCommand(
  command: string,
  args: string[],
  options: { cwd?: string; env?: NodeJS.ProcessEnv; timeoutMs?: number } = {}
): CommandResult {
  const cwd = options.cwd ?? ROOT_DIR;
  const result = spawnSync(command, args, {
    cwd,
    env: { ...process.env, ...options.env },
    encoding: "utf8",
    timeout: options.timeoutMs ?? 120_000
  });

  return {
    command,
    args,
    cwd,
    status: result.status,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? ""
  };
}

export function runChecked(
  command: string,
  args: string[],
  options: { cwd?: string; env?: NodeJS.ProcessEnv; timeoutMs?: number } = {}
) {
  const result = runCommand(command, args, options);
  if (result.status !== 0) {
    const rendered = `${command} ${args.join(" ")}`;
    throw new Error(
      `Command failed (${result.status}) in ${result.cwd}: ${rendered}\n${result.stdout}\n${result.stderr}`
    );
  }
  return result;
}

export function commandOutput(command: string, args: string[]) {
  const result = runCommand(command, args, { timeoutMs: 20_000 });
  return result.status === 0 ? result.stdout.trim() || result.stderr.trim() : "";
}

export async function sha256File(file: string) {
  const hash = crypto.createHash("sha256");
  hash.update(await fs.readFile(file));
  return hash.digest("hex");
}

export async function sha256Text(value: string) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

export async function stableSourceCommit(repoId: string) {
  const files = await listFiles(fixtureDir(repoId));
  const hash = crypto.createHash("sha256");
  for (const file of files.sort()) {
    if (file.includes(`${path.sep}dist${path.sep}`)) {
      continue;
    }
    hash.update(path.relative(fixtureDir(repoId), file));
    hash.update(await fs.readFile(file));
  }
  return hash.digest("hex").slice(0, 12);
}

export async function listFiles(dir: string): Promise<string[]> {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.name === "node_modules" || entry.name === "dist") {
      continue;
    }
    if (entry.isDirectory()) {
      files.push(...(await listFiles(full)));
    } else if (entry.isFile()) {
      files.push(full);
    }
  }
  return files;
}

export async function listTaskManifests() {
  if (!(await pathExists(TASKS_DIR))) {
    return [];
  }
  const entries = await fs.readdir(TASKS_DIR, { withFileTypes: true });
  const manifests: Array<{ dir: string; task: TaskManifest }> = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) {
      continue;
    }
    const dir = path.join(TASKS_DIR, entry.name);
    const manifest = path.join(dir, "task.json");
    if (await pathExists(manifest)) {
      manifests.push({ dir, task: await readJson<TaskManifest>(manifest) });
    }
  }
  return manifests.sort((a, b) =>
    a.task.instance_id.localeCompare(b.task.instance_id)
  );
}

export async function nextFreePort() {
  return new Promise<number>((resolve, reject) => {
    const server = net.createServer();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        server.close(() => reject(new Error("Could not allocate a port")));
        return;
      }
      const port = address.port;
      server.close(() => resolve(port));
    });
  });
}

export async function waitForHttp(url: string, timeoutMs = 30_000) {
  const started = Date.now();
  let lastError: unknown;
  while (Date.now() - started < timeoutMs) {
    try {
      const response = await fetch(url);
      if (response.ok || response.status < 500) {
        return;
      }
    } catch (error) {
      lastError = error;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Timed out waiting for ${url}: ${String(lastError)}`);
}

export function spawnProcess(
  command: string,
  args: string[],
  options: { cwd?: string; env?: NodeJS.ProcessEnv } = {}
) {
  return spawn(command, args, {
    cwd: options.cwd ?? ROOT_DIR,
    env: { ...process.env, ...options.env },
    stdio: ["ignore", "pipe", "pipe"]
  });
}

export function relativeToTask(taskDirPath: string, absolutePath: string) {
  return path.relative(taskDirPath, absolutePath).split(path.sep).join("/");
}

export function resolveTaskPath(taskDirPath: string, relativePath: string) {
  return path.join(taskDirPath, relativePath);
}
