// Usage: node render.mjs <elements.json> <out.png>
import { chromium } from "playwright-core";
import fs from "fs";
import path from "path";

const [input, output] = process.argv.slice(2);
if (!input || !output) {
  console.error("usage: node render.mjs <elements.json> <out.png>");
  process.exit(1);
}

const cache = path.join(process.env.HOME, "Library/Caches/ms-playwright");
const chromiumDir = fs.readdirSync(cache).filter(d => d.startsWith("chromium-")).sort().at(-1);
const exe = path.join(cache, chromiumDir, "chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing");

const browser = await chromium.launch({ executablePath: exe });
const page = await browser.newPage();
await page.setContent(`<html><body><script>window.EXCALIDRAW_ASSET_PATH="https://esm.sh/@excalidraw/excalidraw@0.18.0/dist/prod/";</script>
<script type="module">
import * as X from "https://esm.sh/@excalidraw/excalidraw@0.18.0?bundle-deps";
window.X = X; window.ready = true;
</script></body></html>`);
await page.waitForFunction(() => window.ready, null, { timeout: 120000 });

// cameraUpdate and restoreCheckpoint are MCP-only pseudo-elements.
const raw = JSON.parse(fs.readFileSync(input, "utf8")).filter(e => !["cameraUpdate", "restoreCheckpoint", "delete"].includes(e.type));
const b64 = await page.evaluate(async (raw) => {
  const els = window.X.convertToExcalidrawElements(raw, { regenerateIds: false });
  // Wait for the hand-drawn font so text isn't measured with a fallback.
  await document.fonts.ready;
  const blob = await window.X.exportToBlob({ elements: els, appState: { exportBackground: true, viewBackgroundColor: "#ffffff" }, files: null, exportPadding: 30, getDimensions: (w, h) => ({ width: w * 2, height: h * 2, scale: 2 }) });
  const buf = new Uint8Array(await blob.arrayBuffer());
  let s = ""; for (const b of buf) s += String.fromCharCode(b); return btoa(s);
}, raw);
fs.writeFileSync(output, Buffer.from(b64, "base64"));
await browser.close();
console.log("wrote", output);
