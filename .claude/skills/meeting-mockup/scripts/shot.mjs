#!/usr/bin/env node
// 시안 화면을 PNG 로 찍는다: shot.mjs <url> <저장 경로> <버전> — spec-format §8. 시험은 DMES_MOCKUP_SHOT_CMD 로 바꾼다.
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const [url, out, version] = process.argv.slice(2);
const frontend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..", "src/frontend");
const { chromium } = createRequire(path.join(frontend, "package.json"))("@playwright/test");

// 설치된 Chrome 먼저, 없으면 내장 chromium
const browser = await chromium.launch({ channel: "chrome" }).catch(() => chromium.launch());
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(url);
  await page.waitForSelector(`html[data-shot-ready="${version}"]`, { timeout: 30000 });
  await page.screenshot({ path: out, fullPage: true });
} finally {
  await browser.close();
}
