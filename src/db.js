importScripts("../vendor/sql-wasm.js");

const DB_NAME = "better-history-search";
const DB_STORE = "sqlite";
const DB_KEY = "history.sqlite";
const SCHEMA_VERSION = 1;

let sqlReadyPromise = null;
let dbReadyPromise = null;
let db = null;
let saveTimer = null;

function openIdb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(DB_STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function idbGet(key) {
  const database = await openIdb();
  return new Promise((resolve, reject) => {
    const tx = database.transaction(DB_STORE, "readonly");
    const request = tx.objectStore(DB_STORE).get(key);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error);
    tx.oncomplete = () => database.close();
    tx.onerror = () => {
      database.close();
      reject(tx.error);
    };
  });
}

async function idbPut(key, value) {
  const database = await openIdb();
  return new Promise((resolve, reject) => {
    const tx = database.transaction(DB_STORE, "readwrite");
    tx.objectStore(DB_STORE).put(value, key);
    tx.oncomplete = () => {
      database.close();
      resolve();
    };
    tx.onerror = () => {
      database.close();
      reject(tx.error);
    };
  });
}

async function getSql() {
  if (!sqlReadyPromise) {
    sqlReadyPromise = initSqlJs({
      locateFile: (file) => chrome.runtime.getURL(`vendor/${file}`)
    });
  }
  return sqlReadyPromise;
}

function exec(sql, params = []) {
  const statement = db.prepare(sql);
  try {
    statement.bind(params);
    const rows = [];
    while (statement.step()) rows.push(statement.getAsObject());
    return rows;
  } finally {
    statement.free();
  }
}

function run(sql, params = []) {
  const statement = db.prepare(sql);
  try {
    statement.run(params);
  } finally {
    statement.free();
  }
}

function migrate() {
  db.run("PRAGMA journal_mode=MEMORY");
  db.run("PRAGMA temp_store=MEMORY");
  db.run(`
    CREATE TABLE IF NOT EXISTS meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS pages (
      url TEXT PRIMARY KEY,
      normalized_url TEXT NOT NULL,
      title TEXT NOT NULL DEFAULT '',
      domain TEXT NOT NULL DEFAULT '',
      favicon_url TEXT NOT NULL DEFAULT '',
      visit_count INTEGER NOT NULL DEFAULT 0,
      typed_count INTEGER NOT NULL DEFAULT 0,
      first_visit_time REAL,
      last_visit_time REAL,
      last_indexed_time REAL NOT NULL,
      metadata_json TEXT NOT NULL DEFAULT '{}',
      metadata_text TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS visits (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      url TEXT NOT NULL,
      visit_id TEXT,
      referring_visit_id TEXT,
      transition TEXT,
      visit_time REAL NOT NULL,
      FOREIGN KEY (url) REFERENCES pages(url) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_pages_last_visit ON pages(last_visit_time DESC);
    CREATE INDEX IF NOT EXISTS idx_pages_domain ON pages(domain);
    CREATE INDEX IF NOT EXISTS idx_visits_url_time ON visits(url, visit_time DESC);
  `);
  run("INSERT OR REPLACE INTO meta (key, value) VALUES ('schema_version', ?)", [String(SCHEMA_VERSION)]);
}

async function openDatabase() {
  if (dbReadyPromise) return dbReadyPromise;
  dbReadyPromise = (async () => {
    const SQL = await getSql();
    const bytes = await idbGet(DB_KEY);
    db = bytes ? new SQL.Database(new Uint8Array(bytes)) : new SQL.Database();
    migrate();
    return db;
  })();
  return dbReadyPromise;
}

async function flushNow() {
  await openDatabase();
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  const bytes = db.export();
  await idbPut(DB_KEY, bytes.buffer);
  await chrome.storage.local.set({ lastSaveTime: Date.now(), dbBytes: bytes.byteLength });
}

async function exportBytes() {
  await openDatabase();
  return db.export();
}

async function replaceDatabase(bytes) {
  const SQL = await getSql();
  if (db) db.close();
  db = new SQL.Database(new Uint8Array(bytes));
  dbReadyPromise = Promise.resolve(db);
  migrate();
  await flushNow();
}

function scheduleFlush(delay = 1500) {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    flushNow().catch((error) => console.error("Better History Search save failed", error));
  }, delay);
}

function normalizeUrl(url) {
  return String(url || "").trim();
}

function domainForUrl(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

function faviconForUrl(url) {
  return chrome.runtime.getURL(`/_favicon/?pageUrl=${encodeURIComponent(url)}&size=32`);
}

function metadataText(metadata) {
  if (!metadata || typeof metadata !== "object") return "";
  return [
    metadata.description,
    metadata.keywords,
    metadata.author,
    metadata.ogTitle,
    metadata.ogDescription,
    metadata.siteName
  ].filter(Boolean).join(" ");
}

async function upsertPage(page) {
  await openDatabase();
  const url = normalizeUrl(page.url);
  if (!url || !/^https?:|^file:|^ftp:/i.test(url)) return;

  const now = Date.now();
  const metadata = page.metadata && typeof page.metadata === "object" ? page.metadata : {};
  const metadataJson = JSON.stringify(metadata);
  const metadataSearchText = metadataText(metadata);

  run(`
    INSERT INTO pages (
      url, normalized_url, title, domain, favicon_url, visit_count, typed_count,
      first_visit_time, last_visit_time, last_indexed_time, metadata_json, metadata_text
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(url) DO UPDATE SET
      normalized_url = excluded.normalized_url,
      title = CASE WHEN excluded.title != '' THEN excluded.title ELSE pages.title END,
      domain = excluded.domain,
      favicon_url = excluded.favicon_url,
      visit_count = MAX(pages.visit_count, excluded.visit_count),
      typed_count = MAX(pages.typed_count, excluded.typed_count),
      first_visit_time = CASE
        WHEN pages.first_visit_time IS NULL THEN excluded.first_visit_time
        WHEN excluded.first_visit_time IS NULL THEN pages.first_visit_time
        ELSE MIN(pages.first_visit_time, excluded.first_visit_time)
      END,
      last_visit_time = MAX(COALESCE(pages.last_visit_time, 0), COALESCE(excluded.last_visit_time, 0)),
      last_indexed_time = excluded.last_indexed_time,
      metadata_json = CASE WHEN excluded.metadata_json != '{}' THEN excluded.metadata_json ELSE pages.metadata_json END,
      metadata_text = CASE WHEN excluded.metadata_text != '' THEN excluded.metadata_text ELSE pages.metadata_text END
  `, [
    url,
    url.toLowerCase(),
    page.title || "",
    domainForUrl(url),
    faviconForUrl(url),
    Number(page.visitCount || page.visit_count || 0),
    Number(page.typedCount || page.typed_count || 0),
    Number(page.firstVisitTime || page.first_visit_time || page.lastVisitTime || page.last_visit_time || now),
    Number(page.lastVisitTime || page.last_visit_time || now),
    now,
    metadataJson,
    metadataSearchText
  ]);

  scheduleFlush();
}

async function addVisit(url, visit) {
  await openDatabase();
  const normalized = normalizeUrl(url);
  if (!normalized) return;
  run(`
    INSERT INTO visits (url, visit_id, referring_visit_id, transition, visit_time)
    SELECT ?, ?, ?, ?, ?
    WHERE NOT EXISTS (
      SELECT 1 FROM visits
      WHERE url = ?
        AND visit_id = ?
        AND visit_time = ?
    )
  `, [
    normalized,
    visit.visitId == null ? "" : String(visit.visitId),
    visit.referringVisitId == null ? "" : String(visit.referringVisitId),
    visit.transition || "",
    Number(visit.visitTime || Date.now()),
    normalized,
    visit.visitId == null ? "" : String(visit.visitId),
    Number(visit.visitTime || Date.now())
  ]);
  scheduleFlush();
}

async function addVisits(url, visits) {
  await openDatabase();
  db.run("BEGIN TRANSACTION");
  try {
    for (const visit of visits || []) {
      const normalized = normalizeUrl(url);
      if (!normalized) continue;
      run(`
        INSERT INTO visits (url, visit_id, referring_visit_id, transition, visit_time)
        SELECT ?, ?, ?, ?, ?
        WHERE NOT EXISTS (
          SELECT 1 FROM visits
          WHERE url = ?
            AND visit_id = ?
            AND visit_time = ?
        )
      `, [
        normalized,
        visit.visitId == null ? "" : String(visit.visitId),
        visit.referringVisitId == null ? "" : String(visit.referringVisitId),
        visit.transition || "",
        Number(visit.visitTime || Date.now()),
        normalized,
        visit.visitId == null ? "" : String(visit.visitId),
        Number(visit.visitTime || Date.now())
      ]);
    }
    db.run("COMMIT");
  } catch (error) {
    db.run("ROLLBACK");
    throw error;
  }
  scheduleFlush();
}

async function recentPages(limit = 1500) {
  await openDatabase();
  return exec(`
    SELECT url, title, domain, favicon_url, visit_count, typed_count, first_visit_time,
           last_visit_time, metadata_json, metadata_text
    FROM pages
    ORDER BY last_visit_time DESC
    LIMIT ?
  `, [limit]);
}

async function candidatePages(query, limit = 2500) {
  await openDatabase();
  const parsed = globalThis.BetterHistorySearch?.parseQuery
    ? globalThis.BetterHistorySearch.parseQuery(query)
    : { include: [] };
  const positives = parsed.include || [];

  if (positives.length === 0) return recentPages(limit);

  const clauses = [];
  const params = [];
  for (const term of positives.slice(0, 4)) {
    clauses.push("(normalized_url LIKE ? OR lower(title) LIKE ? OR lower(domain) LIKE ? OR lower(metadata_text) LIKE ?)");
    const like = `%${term.replace(/[%_]/g, "\\$&")}%`;
    params.push(like, like, like, like);
  }

  params.push(limit);
  return exec(`
    SELECT url, title, domain, favicon_url, visit_count, typed_count, first_visit_time,
           last_visit_time, metadata_json, metadata_text
    FROM pages
    WHERE ${clauses.join(" OR ")}
    ORDER BY last_visit_time DESC, visit_count DESC
    LIMIT ?
  `, params);
}

async function stats() {
  await openDatabase();
  const pageRows = exec("SELECT COUNT(*) AS count, MAX(last_visit_time) AS last_visit_time FROM pages");
  const visitRows = exec("SELECT COUNT(*) AS count FROM visits");
  const metaRows = exec("SELECT key, value FROM meta");
  const meta = Object.fromEntries(metaRows.map((row) => [row.key, row.value]));
  const storage = await chrome.storage.local.get(["lastImportTime", "lastImportCount", "lastSaveTime", "dbBytes"]);
  return {
    pages: Number(pageRows[0]?.count || 0),
    visits: Number(visitRows[0]?.count || 0),
    lastVisitTime: Number(pageRows[0]?.last_visit_time || 0),
    meta,
    storage
  };
}

self.HistoryDb = {
  openDatabase,
  flushNow,
  exportBytes,
  replaceDatabase,
  upsertPage,
  addVisit,
  addVisits,
  candidatePages,
  recentPages,
  stats
};
