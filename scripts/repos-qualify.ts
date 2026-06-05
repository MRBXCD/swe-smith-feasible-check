import path from "node:path";
import {
  ensureDir,
  fixtureDir,
  REPOS_DIR,
  stableSourceCommit,
  writeJson
} from "./lib/common.js";
import { capturePage, compareScreenshots } from "./lib/browser.js";
import { runFixtureBuild, runFixtureUnit } from "./lib/tasks.js";

const repos = [
  {
    repo_id: "synth-dashboard",
    stableRoute: "/dashboard/overview",
    viewport: { width: 1365, height: 900 }
  },
  {
    repo_id: "synth-kanban",
    stableRoute: "/board",
    viewport: { width: 1365, height: 900 }
  }
] as const;

let failures = 0;

for (const repo of repos) {
  const repoDir = fixtureDir(repo.repo_id);
  const outputDir = path.join(REPOS_DIR, repo.repo_id);
  await ensureDir(outputDir);

  const build = await runFixtureBuild(repoDir);
  const unit = await runFixtureUnit(repoDir);

  const shots = [
    path.join(outputDir, "stable-1.png"),
    path.join(outputDir, "stable-2.png"),
    path.join(outputDir, "stable-3.png")
  ];
  let stable = false;
  let stabilityDetail: unknown = null;

  try {
    for (const shot of shots) {
      await capturePage({
        repoDir,
        route: repo.stableRoute,
        viewport: repo.viewport,
        screenshotPath: shot
      });
    }
    const first = await compareScreenshots(shots[0], shots[1]);
    const second = await compareScreenshots(shots[1], shots[2]);
    stable = first.diffRatio < 0.0002 && second.diffRatio < 0.0002;
    stabilityDetail = { first, second };
  } catch (error) {
    stabilityDetail = error instanceof Error ? error.message : String(error);
  }

  const qualified = build.status === 0 && unit.status === 0 && stable;
  if (!qualified) {
    failures += 1;
  }

  const envSpec = {
    repo_id: repo.repo_id,
    source_commit: await stableSourceCommit(repo.repo_id),
    install_command: "pnpm install",
    build_command: `pnpm --dir fixtures/${repo.repo_id} build`,
    test_command: `pnpm --dir fixtures/${repo.repo_id} test`,
    dev_command: `pnpm exec vite fixtures/${repo.repo_id} --host 127.0.0.1`,
    screenshot_command: "pnpm tasks:generate -- --count 30",
    validation_command: "pnpm tasks:validate"
  };

  await writeJson(path.join(outputDir, "env_spec.json"), envSpec);
  await writeJson(path.join(outputDir, "qualification.json"), {
    repo_id: repo.repo_id,
    qualified,
    checked_at: new Date().toISOString(),
    build: {
      status: build.status,
      stdout: build.stdout.slice(-4000),
      stderr: build.stderr.slice(-4000)
    },
    unit: {
      status: unit.status,
      stdout: unit.stdout.slice(-4000),
      stderr: unit.stderr.slice(-4000)
    },
    screenshot_stability: {
      pass: stable,
      detail: stabilityDetail
    }
  });

  console.log(`${qualified ? "qualified" : "failed"} ${repo.repo_id}`);
}

await ensureDir(path.join(REPOS_DIR, "external"));
await writeJson(path.join(REPOS_DIR, "external", "qualification.json"), {
  repo_id: "external",
  qualified: false,
  skipped: true,
  reason:
    "External repo qualification is optional for v1 and requires network clone/install authorization."
});

if (failures > 0) {
  process.exitCode = 1;
}
