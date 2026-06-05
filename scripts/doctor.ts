import {
  commandOutput,
  DEFAULT_CODEX_MODEL,
  ensureDir,
  pathExists,
  RESULTS_DIR,
  runCommand,
  writeJson
} from "./lib/common.js";
import { loadLocalEnv } from "./lib/local-env.js";
import { chromium } from "@playwright/test";

type Check = {
  name: string;
  ok: boolean;
  detail: string;
  required: boolean;
};

function hasCommand(command: string, args: string[] = ["--version"]) {
  const result = runCommand(command, args, { timeoutMs: 20_000 });
  return {
    ok: result.status === 0,
    detail:
      result.status === 0
        ? (result.stdout || result.stderr).trim()
        : `${result.stderr || result.stdout}`.trim()
  };
}

const localEnv = await loadLocalEnv();
const nodeMajor = Number(process.versions.node.split(".")[0]);
const codex = hasCommand("codex", ["--version"]);
const bwrap = hasCommand("bwrap", ["--version"]);
const codexHelp = commandOutput("codex", ["exec", "--help"]);
const pnpmVersion =
  process.env.npm_config_user_agent?.match(/pnpm\/([^\s]+)/)?.[1] ??
  commandOutput("pnpm", ["--version"]);
const chromiumPath = chromium.executablePath();
const chromiumInstalled = await pathExists(chromiumPath);
const codexModel = process.env.CODEX_MODEL || DEFAULT_CODEX_MODEL;

const checks: Check[] = [
  {
    name: "Node.js >= 20",
    ok: nodeMajor >= 20,
    detail: process.version,
    required: true
  },
  {
    name: "pnpm",
    ok: Boolean(pnpmVersion),
    detail: pnpmVersion || "not found",
    required: true
  },
  {
    name: "Playwright Chromium",
    ok: chromiumInstalled,
    detail: chromiumInstalled
      ? chromiumPath
      : "missing; run pnpm exec playwright install chromium",
    required: true
  },
  {
    name: "Codex CLI",
    ok: codex.ok,
    detail: codex.detail || "not found",
    required: true
  },
  {
    name: "Codex exec automation flags",
    ok:
      codexHelp.includes("--sandbox") &&
      codexHelp.includes("--skip-git-repo-check"),
    detail: codexHelp.includes("--full-auto")
      ? "legacy --full-auto available"
      : "new exec interface; runner uses --sandbox workspace-write without --full-auto",
    required: true
  },
  {
    name: "Codex model",
    ok: Boolean(codexModel),
    detail: process.env.CODEX_MODEL
      ? `${codexModel} from local.env or shell`
      : `${codexModel} default`,
    required: true
  },
  {
    name: "bubblewrap",
    ok: bwrap.ok,
    detail: bwrap.detail || "optional for v1 unless stricter sandboxing is added",
    required: false
  },
  {
    name: "local.env",
    ok: localEnv.loaded,
    detail: localEnv.loaded
      ? `loaded ${localEnv.keys.length} keys`
      : "missing; create local.env for Gemini settings",
    required: false
  },
  {
    name: "GEMINI_API_KEY",
    ok: Boolean(process.env.GEMINI_API_KEY),
    detail: process.env.GEMINI_API_KEY ? "present" : "missing; needed for pnpm gemini:parse",
    required: false
  }
];

for (const check of checks) {
  const prefix = check.ok ? "ok" : check.required ? "missing" : "warn";
  console.log(`${prefix.padEnd(8)} ${check.name}: ${check.detail}`);
}

await ensureDir(RESULTS_DIR);
await writeJson(`${RESULTS_DIR}/doctor.json`, {
  checked_at: new Date().toISOString(),
  checks
});

const failedRequired = checks.filter((check) => check.required && !check.ok);
if (failedRequired.length > 0) {
  process.exitCode = 1;
}
