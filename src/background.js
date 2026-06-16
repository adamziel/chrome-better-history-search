importScripts("search.js", "db.js");

const DEFAULT_SUGGESTION = [
  "<match>Search archived history</match>",
  "<dim>sort:date · sort:visits · sort:alpha · -exclude · limit:50</dim>"
].join(" ");
const DEFAULT_OMNIBOX_LIMIT = 12;
const MAX_OMNIBOX_LIMIT = 50;
const DEFAULT_PAGE_LIMIT = 100;
const IMPORT_BATCH_SIZE = 2000;
const IMPORT_ALARM = "better-history-import";

chrome.omnibox.setDefaultSuggestion({ description: DEFAULT_SUGGESTION });

function escapeXml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatDate(ms) {
  if (!ms) return "unknown date";
  try {
    return new Intl.DateTimeFormat("en", {
      month: "short",
      day: "numeric",
      year: "numeric"
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toLocaleDateString();
  }
}

function suggestionForRecord(record) {
  const title = record.title || record.url;
  const visits = Number(record.visit_count || 0);
  const description = [
    `<match>${escapeXml(title)}</match>`,
    `<dim>${escapeXml(record.domain || "")}</dim>`,
    `<url>${escapeXml(record.url)}</url>`,
    `<dim>${escapeXml(formatDate(record.last_visit_time))}${visits ? ` · ${visits} visits` : ""}</dim>`
  ].join(" ");

  return {
    content: record.url,
    description
  };
}

function clampLimit(value, fallback) {
  const limit = Number(value || 0);
  if (!Number.isFinite(limit) || limit <= 0) return fallback;
  return Math.min(500, Math.max(1, Math.floor(limit)));
}

function bytesToBase64(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

function base64ToBytes(value) {
  const binary = atob(String(value || ""));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function optionsPageUrl({ query = "", limit = DEFAULT_PAGE_LIMIT, sort = "", direction = "" } = {}) {
  const url = new URL(chrome.runtime.getURL("src/options.html"));
  if (query) url.searchParams.set("q", query);
  if (limit) url.searchParams.set("limit", String(limit));
  if (sort) url.searchParams.set("sort", sort);
  if (direction) url.searchParams.set("order", direction);
  return url.href;
}

function moreResultsSuggestion(query, currentLimit) {
  const parsed = BetterHistorySearch.parseQuery(query);
  const nextLimit = Math.min(500, Math.max(DEFAULT_PAGE_LIMIT, currentLimit * 2));
  const content = `bhs://more?query=${encodeURIComponent(query)}&limit=${nextLimit}`;
  const sortText = parsed.sort && parsed.sort !== "best" ? ` · sort:${parsed.sort}` : "";
  return {
    content,
    description: `<match>Show more results</match> <dim>${nextLimit} results in Better History Search${sortText}</dim>`
  };
}

async function openMoreResults(content, disposition) {
  const url = new URL(content);
  const query = url.searchParams.get("query") || "";
  const limit = clampLimit(url.searchParams.get("limit"), DEFAULT_PAGE_LIMIT);
  const parsed = BetterHistorySearch.parseQuery(query);
  const target = optionsPageUrl({
    query,
    limit,
    sort: parsed.sort,
    direction: parsed.direction
  });

  if (disposition === "currentTab") {
    await chrome.tabs.update({ url: target });
  } else {
    await chrome.tabs.create({ url: target, active: disposition !== "backgroundTab" });
  }
}

async function search(query, options = {}) {
  const requestedLimit = typeof options === "number" ? options : options.limit;
  const parsed = BetterHistorySearch.parseQuery(query);
  const limit = clampLimit(requestedLimit || parsed.limit, 20);
  const candidateLimit = Math.max(3000, Math.min(20000, limit * 100));
  const candidates = await HistoryDb.candidatePages(query, candidateLimit);
  return BetterHistorySearch.rankRecords(candidates, query, {
    ...(typeof options === "object" ? options : {}),
    limit
  });
}

async function resetImportState() {
  await chrome.storage.local.set({
    importStatus: "running",
    importStartedAt: Date.now(),
    importEndTime: Date.now(),
    lastImportCount: 0
  });
  await chrome.alarms.create(IMPORT_ALARM, { delayInMinutes: 0.01 });
}

async function ensureInitialImport() {
  const state = await chrome.storage.local.get(["importStatus", "lastImportTime"]);
  if (state.lastImportTime || state.importStatus === "running") return;
  await resetImportState();
}

async function importChromeHistoryChunk() {
  await HistoryDb.openDatabase();
  const state = await chrome.storage.local.get(["importEndTime", "lastImportCount"]);
  const endTime = Number(state.importEndTime || Date.now());
  const currentCount = Number(state.lastImportCount || 0);

  const historyItems = await chrome.history.search({
    text: "",
    startTime: 0,
    endTime,
    maxResults: IMPORT_BATCH_SIZE
  });

  let imported = currentCount;
  let oldestVisitTime = endTime;
  for (const item of historyItems) {
    await HistoryDb.upsertPage(item);
    try {
      const visits = await chrome.history.getVisits({ url: item.url });
      await HistoryDb.addVisits(item.url, visits);
    } catch (error) {
      console.warn("Better History Search visit import failed", item.url, error);
    }
    imported += 1;
    oldestVisitTime = Math.min(oldestVisitTime, Number(item.lastVisitTime || oldestVisitTime));
  }

  await HistoryDb.flushNow();

  if (historyItems.length === IMPORT_BATCH_SIZE && oldestVisitTime > 0) {
    await chrome.storage.local.set({
      importStatus: "running",
      importEndTime: oldestVisitTime - 1,
      lastImportCount: imported
    });
    await chrome.alarms.create(IMPORT_ALARM, { delayInMinutes: 0.01 });
    return { done: false, imported };
  }

  await chrome.storage.local.set({
    importStatus: "complete",
    lastImportTime: Date.now(),
    lastImportCount: imported,
    importEndTime: 0
  });
  return { done: true, imported };
}

async function indexTab(tab) {
  if (!tab?.url || !/^https?:|^file:|^ftp:/i.test(tab.url)) return;

  const page = {
    url: tab.url,
    title: tab.title || "",
    lastVisitTime: Date.now(),
    visitCount: 1,
    metadata: {}
  };

  try {
    const [metadata] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => {
        const meta = {};
        const read = (selector, attr = "content") => document.querySelector(selector)?.getAttribute(attr) || "";
        meta.description = read('meta[name="description"]');
        meta.keywords = read('meta[name="keywords"]');
        meta.author = read('meta[name="author"]');
        meta.ogTitle = read('meta[property="og:title"]');
        meta.ogDescription = read('meta[property="og:description"]');
        meta.siteName = read('meta[property="og:site_name"]');
        meta.canonical = document.querySelector('link[rel="canonical"]')?.href || "";
        return meta;
      }
    });
    page.metadata = metadata?.result || {};
  } catch {
    // Some pages disallow script injection; history data is still useful.
  }

  await HistoryDb.upsertPage(page);
}

chrome.runtime.onInstalled.addListener(() => {
  resetImportState().catch((error) => {
    console.error("Better History Search import failed", error);
    chrome.storage.local.set({ importStatus: "failed", importError: String(error?.message || error) });
  });
});

chrome.runtime.onStartup.addListener(() => {
  ensureInitialImport().catch((error) => {
    console.error("Better History Search startup import check failed", error);
  });
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name !== IMPORT_ALARM) return;
  importChromeHistoryChunk().catch((error) => {
    console.error("Better History Search import chunk failed", error);
    chrome.storage.local.set({ importStatus: "failed", importError: String(error?.message || error) });
  });
});

chrome.history.onVisited.addListener((item) => {
  (async () => {
    await HistoryDb.upsertPage(item);
    const visits = await chrome.history.getVisits({ url: item.url });
    const latestVisit = visits.sort((a, b) => Number(b.visitTime || 0) - Number(a.visitTime || 0))[0];
    if (latestVisit) await HistoryDb.addVisit(item.url, latestVisit);
  })().catch((error) => console.error("History visit index failed", error));
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status !== "complete") return;
  indexTab(tab).catch((error) => console.error("Tab metadata index failed", error));
});

chrome.omnibox.onInputChanged.addListener((text, suggest) => {
  const parsed = BetterHistorySearch.parseQuery(text);
  const requestedLimit = clampLimit(parsed.limit, DEFAULT_OMNIBOX_LIMIT);
  const limit = Math.min(MAX_OMNIBOX_LIMIT, requestedLimit);

  search(text, { limit: limit + 1 }).then((records) => {
    const suggestions = records.slice(0, limit).map(suggestionForRecord);
    if (records.length > limit) suggestions.push(moreResultsSuggestion(text, limit));
    suggest(suggestions);
  }).catch((error) => {
    console.error("Better History Search query failed", error);
    suggest([]);
  });
});

chrome.omnibox.onInputEntered.addListener((text, disposition) => {
  (async () => {
    if (text.startsWith("bhs://more?")) {
      await openMoreResults(text, disposition);
      return;
    }

    let target = /^https?:\/\//i.test(text) || /^file:\/\//i.test(text) ? text : "";
    if (!target) {
      const [first] = await search(text, 1);
      target = first?.url || `https://www.google.com/search?q=${encodeURIComponent(text)}`;
    }
    if (disposition === "currentTab") {
      chrome.tabs.update({ url: target });
    } else {
      chrome.tabs.create({ url: target, active: disposition !== "backgroundTab" });
    }
  })().catch((error) => console.error("Better History Search open failed", error));
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    if (message?.type === "stats") return HistoryDb.stats();
    if (message?.type === "reimport") {
      await resetImportState();
      const result = await importChromeHistoryChunk();
      return { imported: result.imported, done: result.done, stats: await HistoryDb.stats() };
    }
    if (message?.type === "exportDatabase") {
      const bytes = await HistoryDb.exportBytes();
      return { base64: bytesToBase64(bytes), byteLength: bytes.byteLength };
    }
    if (message?.type === "importDatabase") {
      const bytes = base64ToBytes(message.base64);
      await HistoryDb.replaceDatabase(bytes);
      return { stats: await HistoryDb.stats() };
    }
    if (message?.type === "search") {
      return {
        results: await search(message.query || "", {
          limit: message.limit || 20,
          sort: message.sort,
          direction: message.direction
        })
      };
    }
    return { error: "unknown message" };
  })().then(sendResponse).catch((error) => sendResponse({ error: String(error?.message || error) }));
  return true;
});

ensureInitialImport().catch((error) => {
  console.error("Better History Search initial import check failed", error);
});
