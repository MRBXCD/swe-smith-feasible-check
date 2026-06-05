import { chromium, type Browser, type Page } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import pixelmatch from "pixelmatch";
import { PNG } from "pngjs";
import { createServer, type ViteDevServer } from "vite";
import {
  ensureDir,
  nextFreePort,
  waitForHttp,
  type Viewport
} from "./common.js";

type CaptureOptions = {
  repoDir: string;
  route: string;
  viewport: Viewport;
  screenshotPath: string;
  domSummaryPath?: string;
  accessibilityTreePath?: string;
};

type ViteServer = {
  baseUrl: string;
  server: ViteDevServer;
  stop: () => Promise<void>;
};

export type ImageComparison = {
  width: number;
  height: number;
  diffPixels: number;
  diffRatio: number;
};

async function startVite(repoDir: string): Promise<ViteServer> {
  const port = await nextFreePort();
  const server = await createServer({
    clearScreen: false,
    logLevel: "error",
    root: repoDir,
    server: {
      host: "127.0.0.1",
      port,
      strictPort: true
    }
  });

  const baseUrl = `http://127.0.0.1:${port}`;
  try {
    await server.listen();
    await waitForHttp(baseUrl, 45_000);
  } catch (error) {
    await server.close();
    throw new Error(`Vite server did not start for ${repoDir}: ${String(error)}`);
  }

  return {
    baseUrl,
    server,
    stop: async () => {
      await server.close();
    }
  };
}

async function summarizeDom(page: Page) {
  return page.evaluate(`(() => {
    const selectors = [
      "[data-component]",
      "main",
      "header",
      "nav",
      "section",
      "article",
      "button",
      "h1",
      "h2",
      "h3",
      "table",
      "th",
      "td",
      ".status-pill",
      ".task-card",
      ".filter-chip"
    ];

    function isVisible(element) {
      const rect = element.getBoundingClientRect();
      const style = window.getComputedStyle(element);
      return (
        rect.width > 0 &&
        rect.height > 0 &&
        style.visibility !== "hidden" &&
        style.display !== "none" &&
        Number(style.opacity) !== 0
      );
    }

    return Array.from(document.querySelectorAll(selectors.join(",")))
      .filter(isVisible)
      .slice(0, 140)
      .map((element) => {
        const rect = element.getBoundingClientRect();
        const htmlElement = element;
        const text = (htmlElement.innerText || element.textContent || "")
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 180);
        return {
          tag: element.tagName.toLowerCase(),
          dataComponent: htmlElement.dataset.component ?? null,
          className: htmlElement.className || null,
          text,
          bbox: {
            x: Math.round(rect.x),
            y: Math.round(rect.y),
            width: Math.round(rect.width),
            height: Math.round(rect.height)
          }
        };
      });
  })()`);
}

async function summarizeAccessibility(page: Page) {
  return page.evaluate(`(() => {
    function labelFor(element) {
      const htmlElement = element;
      const aria = htmlElement.getAttribute("aria-label");
      if (aria) {
        return aria;
      }
      const labelledBy = htmlElement.getAttribute("aria-labelledby");
      if (labelledBy) {
        return labelledBy
          .split(/\s+/)
          .map((id) => document.getElementById(id)?.textContent?.trim())
          .filter(Boolean)
          .join(" ");
      }
      return (htmlElement.innerText || element.textContent || "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 140);
    }

    const roleSelectors = [
      "[role]",
      "a",
      "button",
      "input",
      "label",
      "nav",
      "main",
      "header",
      "section",
      "table",
      "th",
      "td",
      "h1",
      "h2"
    ];

    return Array.from(document.querySelectorAll(roleSelectors.join(",")))
      .slice(0, 160)
      .map((element) => {
        const htmlElement = element;
        const rect = htmlElement.getBoundingClientRect();
        return {
          tag: element.tagName.toLowerCase(),
          role: htmlElement.getAttribute("role"),
          ariaLabel: htmlElement.getAttribute("aria-label"),
          name: labelFor(element),
          disabled:
            htmlElement.getAttribute("disabled") !== null ||
            htmlElement.getAttribute("aria-disabled") === "true",
          bbox: {
            x: Math.round(rect.x),
            y: Math.round(rect.y),
            width: Math.round(rect.width),
            height: Math.round(rect.height)
          }
        };
      });
  })()`);
}

async function withBrowser<T>(fn: (browser: Browser) => Promise<T>) {
  const browser = await chromium.launch();
  try {
    return await fn(browser);
  } finally {
    await browser.close();
  }
}

export async function capturePage(options: CaptureOptions) {
  await ensureDir(path.dirname(options.screenshotPath));
  if (options.domSummaryPath) {
    await ensureDir(path.dirname(options.domSummaryPath));
  }
  if (options.accessibilityTreePath) {
    await ensureDir(path.dirname(options.accessibilityTreePath));
  }

  const server = await startVite(options.repoDir);
  try {
    await withBrowser(async (browser) => {
      const page = await browser.newPage({
        deviceScaleFactor: 1,
        viewport: options.viewport
      });
      await page.goto(`${server.baseUrl}${options.route}`, {
        waitUntil: "networkidle"
      });
      await page.waitForSelector("[data-component]", { timeout: 10_000 });
      await page.screenshot({
        animations: "disabled",
        fullPage: false,
        path: options.screenshotPath
      });

      if (options.domSummaryPath) {
        const domSummary = await summarizeDom(page);
        await fs.writeFile(
          options.domSummaryPath,
          `${JSON.stringify(domSummary, null, 2)}\n`,
          "utf8"
        );
      }

      if (options.accessibilityTreePath) {
        const snapshot = await summarizeAccessibility(page);
        await fs.writeFile(
          options.accessibilityTreePath,
          `${JSON.stringify(snapshot, null, 2)}\n`,
          "utf8"
        );
      }
    });
  } finally {
    await server.stop();
  }
}

export async function compareScreenshots(
  expectedPath: string,
  actualPath: string,
  diffPath?: string
): Promise<ImageComparison> {
  const expected = PNG.sync.read(await fs.readFile(expectedPath));
  const actual = PNG.sync.read(await fs.readFile(actualPath));

  if (expected.width !== actual.width || expected.height !== actual.height) {
    throw new Error(
      `Screenshot dimensions differ: expected ${expected.width}x${expected.height}, actual ${actual.width}x${actual.height}`
    );
  }

  const diff = new PNG({ width: expected.width, height: expected.height });
  const diffPixels = pixelmatch(
    expected.data,
    actual.data,
    diff.data,
    expected.width,
    expected.height,
    { threshold: 0.12 }
  );

  if (diffPath) {
    await ensureDir(path.dirname(diffPath));
    await fs.writeFile(diffPath, PNG.sync.write(diff));
  }

  return {
    width: expected.width,
    height: expected.height,
    diffPixels,
    diffRatio: diffPixels / (expected.width * expected.height)
  };
}
