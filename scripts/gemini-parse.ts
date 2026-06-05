import fs from "node:fs/promises";
import path from "node:path";
import {
  ensureDir,
  getArgNumber,
  listTaskManifests,
  parseArgs,
  pathExists,
  readJson,
  resolveTaskPath,
  sha256File,
  sha256Text,
  TMP_DIR,
  writeJson
} from "./lib/common.js";
import { loadLocalEnv } from "./lib/local-env.js";

type VisionObservation = {
  visible_bug: string;
  expected_behavior: string;
  observed_behavior: string;
  likely_ui_region: string;
  likely_component_names: string[];
  bbox_2d: [number, number, number, number];
  repair_hints: string[];
  confidence: number;
  risk_of_misdiagnosis: string;
};

await loadLocalEnv();

const args = parseArgs();
const limit = getArgNumber(args, "limit", Number.POSITIVE_INFINITY);
const force = args.has("force");
const apiKey = process.env.GEMINI_API_KEY;
const model = process.env.GEMINI_VISION_MODEL || "gemini-2.5-flash";

if (!apiKey) {
  throw new Error("GEMINI_API_KEY is required for pnpm gemini:parse");
}

function clip(value: unknown, length: number) {
  return JSON.stringify(value, null, 2).slice(0, length);
}

function stripJson(text: string) {
  const trimmed = text.trim().replace(/^```json\s*/i, "").replace(/```$/i, "");
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) {
    throw new Error(`Gemini response did not contain JSON: ${text.slice(0, 500)}`);
  }
  return trimmed.slice(start, end + 1);
}

function validateObservation(value: unknown): VisionObservation {
  const candidate = value as Partial<VisionObservation>;
  const requiredStrings = [
    "visible_bug",
    "expected_behavior",
    "observed_behavior",
    "likely_ui_region",
    "risk_of_misdiagnosis"
  ] as const;
  for (const key of requiredStrings) {
    if (typeof candidate[key] !== "string") {
      throw new Error(`Gemini JSON missing string field ${key}`);
    }
  }
  if (!Array.isArray(candidate.likely_component_names)) {
    throw new Error("Gemini JSON missing likely_component_names array");
  }
  if (!Array.isArray(candidate.repair_hints)) {
    throw new Error("Gemini JSON missing repair_hints array");
  }
  if (!Array.isArray(candidate.bbox_2d) || candidate.bbox_2d.length !== 4) {
    throw new Error("Gemini JSON missing bbox_2d [x1,y1,x2,y2]");
  }
  if (typeof candidate.confidence !== "number") {
    throw new Error("Gemini JSON missing numeric confidence");
  }
  return candidate as VisionObservation;
}

async function imagePart(file: string) {
  return {
    inline_data: {
      mime_type: "image/png",
      data: (await fs.readFile(file)).toString("base64")
    }
  };
}

async function callGemini(body: unknown) {
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body)
    }
  );
  if (!response.ok) {
    throw new Error(`Gemini HTTP ${response.status}: ${await response.text()}`);
  }
  return response.json() as Promise<{
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  }>;
}

const cacheDir = path.join(TMP_DIR, "gemini-cache");
await ensureDir(cacheDir);

const tasks = (await listTaskManifests()).slice(0, limit);
let parsed = 0;
let failures = 0;

for (const { dir, task } of tasks) {
  const output = resolveTaskPath(dir, task.vision_observation);
  if (!force && (await pathExists(output))) {
    console.log(`cached ${task.instance_id}`);
    continue;
  }

  const expected = resolveTaskPath(dir, task.expected_screenshot);
  const observed = resolveTaskPath(dir, task.observed_screenshot);
  const diff = resolveTaskPath(dir, task.diff_screenshot);
  const dom = await readJson(resolveTaskPath(dir, task.dom_summary));
  const ax = await readJson(resolveTaskPath(dir, task.accessibility_tree));
  const cacheKey = await sha256Text(
    [
      task.instance_id,
      await sha256File(expected),
      await sha256File(observed),
      await sha256File(diff)
    ].join(":")
  );
  const cacheFile = path.join(cacheDir, `${cacheKey}.json`);

  if (!force && (await pathExists(cacheFile))) {
    await fs.copyFile(cacheFile, output);
    parsed += 1;
    console.log(`cache-hit ${task.instance_id}`);
    continue;
  }

  const prompt = `You are a visual UI regression diagnostician.

Compare expected.png, observed.png, and diff.png for this task. Use the route,
viewport, DOM summary, and accessibility tree only to localize the visible issue.
Do not propose broad rewrites. Return only valid JSON matching this schema:

{
  "visible_bug": "string",
  "expected_behavior": "string",
  "observed_behavior": "string",
  "likely_ui_region": "string",
  "likely_component_names": ["string"],
  "bbox_2d": [0, 0, 1000, 1000],
  "repair_hints": ["string"],
  "confidence": 0.0,
  "risk_of_misdiagnosis": "string"
}

Task: ${task.instance_id}
Route: ${task.route}
Viewport: ${task.viewport.width}x${task.viewport.height}
Bug class: ${task.bug_type}
DOM summary:
${clip(dom, 7000)}

Accessibility tree:
${clip(ax, 7000)}
`;

  const body = {
    contents: [
      {
        role: "user",
        parts: [
          { text: prompt },
          await imagePart(expected),
          await imagePart(observed),
          await imagePart(diff)
        ]
      }
    ],
    generationConfig: {
      responseMimeType: "application/json",
      temperature: 0.1
    }
  };

  let lastError: unknown = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const response = await callGemini(body);
      const text =
        response.candidates?.[0]?.content?.parts
          ?.map((part) => part.text ?? "")
          .join("\n") ?? "";
      const observation = validateObservation(JSON.parse(stripJson(text)));
      await writeJson(output, observation);
      await writeJson(cacheFile, observation);
      parsed += 1;
      console.log(`parsed ${task.instance_id}`);
      lastError = null;
      break;
    } catch (error) {
      lastError = error;
    }
  }

  if (lastError) {
    failures += 1;
    await writeJson(path.join(dir, "artifacts", "vision_parser_error.json"), {
      task: task.instance_id,
      error: lastError instanceof Error ? lastError.message : String(lastError)
    });
    console.log(`parser-failed ${task.instance_id}`);
  }
}

console.log(`vision parsed=${parsed} failures=${failures}`);
if (failures > 0) {
  process.exitCode = 1;
}
