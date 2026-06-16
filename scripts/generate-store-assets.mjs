import { mkdir, rm, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import path from "node:path";

const root = path.resolve(new URL("..", import.meta.url).pathname);
const outDir = path.join(root, "store-listing", "assets");
const tempDir = path.join(root, ".asset-temp");
const chromePath = process.env.BHS_CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const colors = {
  ink: "#172026",
  muted: "#5d6b74",
  line: "#d8e1e8",
  paper: "#f8fbfd",
  blue: "#2457d6",
  green: "#1f8f70",
  gold: "#d58b00",
  panel: "#ffffff"
};

function page({ title, subtitle, width, height, variant }) {
  const isPromo = width < 800;
  const isWide = width > 1300;
  const scale = isPromo ? 0.72 : isWide ? 1.15 : 1;
  const h1 = Math.round(44 * scale);
  const body = Math.round(20 * scale);
  const chromeTop = Math.round(90 * scale);
  const cardRadius = Math.round(18 * scale);

  const resultRows = [
    ["Design Systems Handbook", "example.com/design-systems", "Jun 16, 2026 · 42 visits"],
    ["SQLite archive notes", "docs.example.test/sqlite-history", "Jun 14, 2026 · 18 visits"],
    ["Chrome extension docs", "developer.chrome.com/docs/extensions", "Jun 10, 2026 · 9 visits"]
  ].map((row, index) => `
    <div class="result">
      <div class="favicon f${index}"></div>
      <div>
        <strong>${row[0]}</strong>
        <span>${row[1]}</span>
        <em>${row[2]}</em>
      </div>
    </div>
  `).join("");

  const backupRows = `
    <div class="metric"><span>Pages</span><strong>12,840</strong></div>
    <div class="metric"><span>Visits</span><strong>87,212</strong></div>
    <div class="metric"><span>Backup</span><strong>history.sqlite</strong></div>
  `;

  return `<!doctype html>
  <html>
    <head>
      <meta charset="utf-8">
      <style>
        * { box-sizing: border-box; }
        body {
          margin: 0;
          width: ${width}px;
          height: ${height}px;
          overflow: hidden;
          color: ${colors.ink};
          background:
            linear-gradient(135deg, #f9fcff 0%, #edf4f9 100%);
          font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        }
        .frame {
          width: 100%;
          height: 100%;
          padding: ${Math.round((isPromo ? 28 : 52) * scale)}px;
          display: grid;
          grid-template-columns: ${isPromo ? "1fr" : "0.85fr 1.15fr"};
          gap: ${Math.round(36 * scale)}px;
          align-items: center;
        }
        .copy h1 {
          margin: 0 0 ${Math.round(16 * scale)}px;
          font-size: ${h1}px;
          line-height: 1.05;
          letter-spacing: 0;
        }
        .copy p {
          margin: 0;
          color: ${colors.muted};
          font-size: ${body}px;
          line-height: 1.42;
          max-width: ${Math.round(520 * scale)}px;
        }
        .tokens {
          display: flex;
          flex-wrap: wrap;
          gap: ${Math.round(8 * scale)}px;
          margin-top: ${Math.round(24 * scale)}px;
        }
        .tokens span {
          border: 1px solid ${colors.line};
          border-radius: ${Math.round(999 * scale)}px;
          background: white;
          padding: ${Math.round(8 * scale)}px ${Math.round(12 * scale)}px;
          color: ${colors.ink};
          font-size: ${Math.round(14 * scale)}px;
          font-weight: 650;
        }
        .browser {
          display: ${isPromo ? "none" : "block"};
          border: 1px solid ${colors.line};
          border-radius: ${cardRadius}px;
          background: ${colors.panel};
          box-shadow: 0 22px 60px rgba(40, 64, 82, 0.14);
          overflow: hidden;
        }
        .bar {
          height: ${chromeTop}px;
          border-bottom: 1px solid ${colors.line};
          padding: ${Math.round(22 * scale)}px;
          display: grid;
          align-items: center;
        }
        .omnibox {
          height: ${Math.round(46 * scale)}px;
          border-radius: ${Math.round(24 * scale)}px;
          background: ${colors.paper};
          border: 1px solid ${colors.line};
          display: flex;
          align-items: center;
          padding: 0 ${Math.round(20 * scale)}px;
          color: ${colors.muted};
          font-size: ${Math.round(16 * scale)}px;
        }
        .omnibox b { color: ${colors.blue}; margin-right: ${Math.round(10 * scale)}px; }
        .results {
          padding: ${Math.round(20 * scale)}px ${Math.round(24 * scale)}px ${Math.round(24 * scale)}px;
        }
        .result {
          display: grid;
          grid-template-columns: ${Math.round(30 * scale)}px 1fr;
          gap: ${Math.round(14 * scale)}px;
          padding: ${Math.round(14 * scale)}px 0;
          border-bottom: 1px solid ${colors.line};
        }
        .result:last-child { border-bottom: 0; }
        .favicon {
          width: ${Math.round(24 * scale)}px;
          height: ${Math.round(24 * scale)}px;
          border-radius: ${Math.round(7 * scale)}px;
          margin-top: ${Math.round(3 * scale)}px;
        }
        .f0 { background: ${colors.blue}; }
        .f1 { background: ${colors.green}; }
        .f2 { background: ${colors.gold}; }
        .result strong {
          display: block;
          font-size: ${Math.round(17 * scale)}px;
          margin-bottom: ${Math.round(3 * scale)}px;
        }
        .result span,
        .result em {
          display: block;
          color: ${colors.muted};
          font-size: ${Math.round(13 * scale)}px;
          font-style: normal;
        }
        .metrics {
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          gap: ${Math.round(12 * scale)}px;
          padding: ${Math.round(24 * scale)}px;
        }
        .metric {
          border: 1px solid ${colors.line};
          border-radius: ${Math.round(12 * scale)}px;
          padding: ${Math.round(16 * scale)}px;
        }
        .metric span {
          display: block;
          color: ${colors.muted};
          font-size: ${Math.round(12 * scale)}px;
          margin-bottom: ${Math.round(10 * scale)}px;
        }
        .metric strong {
          display: block;
          font-size: ${Math.round(22 * scale)}px;
        }
        .promo-card {
          display: ${isPromo ? "grid" : "none"};
          grid-template-columns: 48px 1fr;
          gap: 14px;
          align-items: center;
          margin-top: 22px;
          border: 1px solid ${colors.line};
          border-radius: 16px;
          background: white;
          padding: 16px;
          box-shadow: 0 16px 40px rgba(40, 64, 82, 0.12);
        }
        .logo {
          width: 48px;
          height: 48px;
          border-radius: 14px;
          background: linear-gradient(135deg, ${colors.blue}, ${colors.green});
          display: grid;
          place-items: center;
          color: white;
          font-weight: 800;
          font-size: 22px;
        }
        .promo-card strong { display: block; font-size: 18px; }
        .promo-card span { display: block; color: ${colors.muted}; font-size: 12px; margin-top: 4px; }
      </style>
    </head>
    <body>
      <div class="frame">
        <section class="copy">
          <h1>${title}</h1>
          <p>${subtitle}</p>
          <div class="tokens">
            <span>h design -github</span>
            <span>sort:visits</span>
            <span>sort:date</span>
            <span>limit:50</span>
          </div>
          <div class="promo-card">
            <div class="logo">h</div>
            <div><strong>SQLite-backed history</strong><span>Local archive, fast recall</span></div>
          </div>
        </section>
        <section class="browser">
          <div class="bar">
            <div class="omnibox"><b>h</b> design -github sort:${variant === "backup" ? "date" : "visits"}</div>
          </div>
          ${variant === "backup" ? `<div class="metrics">${backupRows}</div><div class="results">${resultRows}</div>` : `<div class="results">${resultRows}</div>`}
        </section>
      </div>
    </body>
  </html>`;
}

const assets = [
  {
    file: "promo-small.png",
    width: 440,
    height: 280,
    title: "Better History Search",
    subtitle: "Local SQLite archive with fuzzy address-bar search.",
    variant: "search"
  },
  {
    file: "promo-marquee.png",
    width: 1400,
    height: 560,
    title: "Find the pages Chrome forgot",
    subtitle: "Archive browsing history locally, search with fuzzy filters, and keep SQLite backups you control.",
    variant: "backup"
  },
  {
    file: "screenshot-search.png",
    width: 1280,
    height: 800,
    title: "Search from the address bar",
    subtitle: "Type h, then query with filters like -github, sort:visits, sort:date, and limit:50.",
    variant: "search"
  },
  {
    file: "screenshot-backup.png",
    width: 1280,
    height: 800,
    title: "Own your history archive",
    subtitle: "Reimport Chrome history, review index stats, and save a user-selected SQLite backup file.",
    variant: "backup"
  }
];

function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: "inherit" });
    child.on("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${command} ${args.join(" ")} exited with ${code}`));
    });
    child.on("error", reject);
  });
}

await rm(tempDir, { recursive: true, force: true });
await mkdir(tempDir, { recursive: true });
await mkdir(outDir, { recursive: true });

for (const asset of assets) {
  const htmlPath = path.join(tempDir, asset.file.replace(/\.png$/, ".html"));
  const pngPath = path.join(outDir, asset.file);
  await writeFile(htmlPath, page(asset));
  await run(chromePath, [
    "--headless=new",
    "--hide-scrollbars",
    "--disable-gpu",
    `--window-size=${asset.width},${asset.height}`,
    `--screenshot=${pngPath}`,
    `file://${htmlPath}`
  ]);
}

await rm(tempDir, { recursive: true, force: true });
console.log(`Generated ${assets.length} store listing assets in ${outDir}`);
