import { spawn } from "node:child_process";

const extensionPath = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const profilePath = process.env.BHS_CHROME_PROFILE || `${process.env.HOME}/better-history-chrome-profile`;
const port = Number(process.env.BHS_CHROME_DEBUG_PORT || 9444);
const chromePath = process.env.BHS_CHROME_PATH || "/Applications/Google Chrome.app";
const browserUrl = `http://127.0.0.1:${port}`;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForChrome() {
  for (let i = 0; i < 40; i += 1) {
    try {
      const response = await fetch(`${browserUrl}/json/version`);
      if (response.ok) return response.json();
    } catch {
      // Chrome is still starting.
    }
    await sleep(500);
  }
  throw new Error(`Chrome did not expose DevTools on ${browserUrl}`);
}

function send(ws, method, params = {}) {
  send.nextId = (send.nextId || 0) + 1;
  const id = send.nextId;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${method} timed out`)), 10000);
    ws.addEventListener("message", function handler(event) {
      const message = JSON.parse(event.data);
      if (message.id !== id) return;
      clearTimeout(timer);
      ws.removeEventListener("message", handler);
      if (message.error) reject(new Error(`${method}: ${message.error.message}`));
      else resolve(message.result);
    });
    ws.send(JSON.stringify({ id, method, params }));
  });
}

async function loadExtension(version) {
  const ws = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });
  try {
    const { id } = await send(ws, "Extensions.loadUnpacked", { path: extensionPath });
    return id;
  } finally {
    ws.close();
  }
}

async function openOptions(extensionId) {
  const response = await fetch(`${browserUrl}/json/new?chrome-extension://${extensionId}/src/options.html`, {
    method: "PUT"
  });
  if (!response.ok) {
    throw new Error(`Could not open options page: ${response.status}`);
  }
}

const chrome = spawn("open", [
  "-na",
  chromePath,
  "--args",
  `--user-data-dir=${profilePath}`,
  `--remote-debugging-port=${port}`,
  "--enable-unsafe-extension-debugging",
  "--no-first-run",
  "about:blank"
], {
  detached: true,
  stdio: "ignore"
});
chrome.unref();

const version = await waitForChrome();
const extensionId = await loadExtension(version);
await openOptions(extensionId);

console.log(`Better History Search loaded in Chrome.`);
console.log(`Extension ID: ${extensionId}`);
console.log(`Profile: ${profilePath}`);
