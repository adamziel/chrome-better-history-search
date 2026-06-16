const elements = {
  pages: document.querySelector("#pages"),
  visits: document.querySelector("#visits"),
  dbBytes: document.querySelector("#dbBytes"),
  importStatus: document.querySelector("#importStatus"),
  reimport: document.querySelector("#reimport"),
  backupLocation: document.querySelector("#backupLocation"),
  chooseBackup: document.querySelector("#chooseBackup"),
  saveBackup: document.querySelector("#saveBackup"),
  restoreBackup: document.querySelector("#restoreBackup"),
  form: document.querySelector("#searchForm"),
  query: document.querySelector("#query"),
  sort: document.querySelector("#sort"),
  order: document.querySelector("#order"),
  limit: document.querySelector("#limit"),
  results: document.querySelector("#results"),
  status: document.querySelector("#status"),
  loadMore: document.querySelector("#loadMore")
};

const BACKUP_DB = "better-history-backup-location";
const BACKUP_STORE = "handles";
const BACKUP_KEY = "sqlite";

let backupHandle = null;

function formatBytes(value) {
  const bytes = Number(value || 0);
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function formatDate(value) {
  const ms = Number(value || 0);
  if (!ms) return "never";
  return new Date(ms).toLocaleString();
}

async function send(message) {
  return chrome.runtime.sendMessage(message);
}

function openBackupDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(BACKUP_DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(BACKUP_STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function readBackupHandle() {
  const database = await openBackupDb();
  return new Promise((resolve, reject) => {
    const tx = database.transaction(BACKUP_STORE, "readonly");
    const request = tx.objectStore(BACKUP_STORE).get(BACKUP_KEY);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error);
    tx.oncomplete = () => database.close();
    tx.onerror = () => {
      database.close();
      reject(tx.error);
    };
  });
}

async function writeBackupHandle(handle) {
  const database = await openBackupDb();
  return new Promise((resolve, reject) => {
    const tx = database.transaction(BACKUP_STORE, "readwrite");
    tx.objectStore(BACKUP_STORE).put(handle, BACKUP_KEY);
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

function hasFilePicker() {
  return typeof window.showSaveFilePicker === "function" && typeof window.showOpenFilePicker === "function";
}

function base64ToBytes(value) {
  const binary = atob(String(value || ""));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function bytesToBase64(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

async function ensureWritePermission(handle) {
  const options = { mode: "readwrite" };
  if ((await handle.queryPermission(options)) === "granted") return true;
  return (await handle.requestPermission(options)) === "granted";
}

async function ensureReadPermission(handle) {
  if ((await handle.queryPermission({ mode: "read" })) === "granted") return true;
  return (await handle.requestPermission({ mode: "read" })) === "granted";
}

function updateBackupLocation() {
  if (!hasFilePicker()) {
    elements.backupLocation.textContent = "External file backups require Chrome's File System Access API";
    elements.chooseBackup.disabled = true;
    elements.saveBackup.disabled = true;
    elements.restoreBackup.disabled = true;
    return;
  }

  elements.backupLocation.textContent = backupHandle
    ? `External copy: ${backupHandle.name}`
    : "No external backup file selected";
  elements.saveBackup.disabled = !backupHandle;
}

async function chooseBackupFile() {
  if (!hasFilePicker()) throw new Error("File picker is unavailable in this browser context");
  backupHandle = await window.showSaveFilePicker({
    suggestedName: "better-history-search.sqlite",
    types: [{
      description: "SQLite database",
      accept: {
        "application/vnd.sqlite3": [".sqlite", ".sqlite3", ".db"]
      }
    }]
  });
  await writeBackupHandle(backupHandle);
  updateBackupLocation();
}

async function saveBackupFile() {
  if (!backupHandle) await chooseBackupFile();
  if (!backupHandle) return;
  if (!(await ensureWritePermission(backupHandle))) throw new Error("Write permission was not granted");

  const response = await send({ type: "exportDatabase" });
  if (response.error) throw new Error(response.error);
  const bytes = base64ToBytes(response.base64);
  const writable = await backupHandle.createWritable();
  await writable.write(bytes);
  await writable.close();
  elements.status.textContent = `Saved ${formatBytes(response.byteLength)} SQLite copy to ${backupHandle.name}`;
}

async function restoreBackupFile() {
  if (!hasFilePicker()) throw new Error("File picker is unavailable in this browser context");
  const [handle] = await window.showOpenFilePicker({
    types: [{
      description: "SQLite database",
      accept: {
        "application/vnd.sqlite3": [".sqlite", ".sqlite3", ".db"]
      }
    }]
  });
  if (!handle) return;
  if (!(await ensureReadPermission(handle))) throw new Error("Read permission was not granted");

  const file = await handle.getFile();
  const bytes = new Uint8Array(await file.arrayBuffer());
  const response = await send({ type: "importDatabase", base64: bytesToBase64(bytes) });
  if (response.error) throw new Error(response.error);
  elements.status.textContent = `Restored SQLite database from ${handle.name}`;
  await refreshStats();
}

async function refreshStats() {
  const stats = await send({ type: "stats" });
  if (stats.error) throw new Error(stats.error);
  elements.pages.textContent = Number(stats.pages || 0).toLocaleString();
  elements.visits.textContent = Number(stats.visits || 0).toLocaleString();
  elements.dbBytes.textContent = formatBytes(stats.storage?.dbBytes);
  const status = stats.storage?.lastImportTime
    ? `complete (${formatDate(stats.storage.lastImportTime)})`
    : "pending";
  elements.importStatus.textContent = status;
}

function renderResults(records) {
  elements.results.replaceChildren(...records.map((record) => {
    const li = document.createElement("li");
    const img = document.createElement("img");
    img.src = record.favicon_url || "";
    img.alt = "";
    const content = document.createElement("div");
    const link = document.createElement("a");
    link.href = record.url;
    link.textContent = record.title || record.url;
    const url = document.createElement("div");
    url.className = "url";
    url.textContent = record.url;
    const meta = document.createElement("div");
    meta.className = "meta";
    meta.textContent = `Last visit: ${formatDate(record.last_visit_time)} · Visits: ${record.visit_count || 0}`;
    content.append(link, url, meta);
    li.append(img, content);
    return li;
  }));
}

function selectedLimit() {
  return Math.min(500, Math.max(1, Number(elements.limit.value || 30)));
}

async function runSearch(limit = selectedLimit()) {
  elements.status.textContent = "Searching...";
  elements.loadMore.hidden = true;
  const response = await send({
    type: "search",
    query: elements.query.value,
    limit,
    sort: elements.sort.value,
    direction: elements.order.value
  });
  if (response.error) {
    elements.status.textContent = response.error;
    return;
  }
  renderResults(response.results || []);
  const count = response.results?.length || 0;
  elements.status.textContent = `${count} results`;
  elements.loadMore.hidden = count < limit || limit >= 500;
}

elements.form.addEventListener("submit", async (event) => {
  event.preventDefault();
  await runSearch();
});

elements.loadMore.addEventListener("click", async () => {
  const nextLimit = Math.min(500, selectedLimit() * 2);
  elements.limit.value = String([30, 100, 250, 500].find((value) => value >= nextLimit) || 500);
  await runSearch(nextLimit);
});

elements.reimport.addEventListener("click", async () => {
  elements.reimport.disabled = true;
  elements.status.textContent = "Importing Chrome history...";
  try {
    const response = await send({ type: "reimport" });
    if (response.error) throw new Error(response.error);
    elements.status.textContent = `Imported ${Number(response.imported || 0).toLocaleString()} history entries`;
    await refreshStats();
  } catch (error) {
    elements.status.textContent = error.message;
  } finally {
    elements.reimport.disabled = false;
  }
});

elements.chooseBackup.addEventListener("click", async () => {
  try {
    await chooseBackupFile();
    elements.status.textContent = `Selected ${backupHandle.name}`;
  } catch (error) {
    elements.status.textContent = error.message;
  }
});

elements.saveBackup.addEventListener("click", async () => {
  elements.saveBackup.disabled = true;
  try {
    await saveBackupFile();
  } catch (error) {
    elements.status.textContent = error.message;
  } finally {
    updateBackupLocation();
  }
});

elements.restoreBackup.addEventListener("click", async () => {
  elements.restoreBackup.disabled = true;
  try {
    await restoreBackupFile();
  } catch (error) {
    elements.status.textContent = error.message;
  } finally {
    elements.restoreBackup.disabled = false;
  }
});

readBackupHandle().then((handle) => {
  backupHandle = handle;
  updateBackupLocation();
}).catch(() => {
  updateBackupLocation();
});

updateBackupLocation();

refreshStats().catch((error) => {
  elements.status.textContent = error.message;
});

const params = new URLSearchParams(location.search);
const initialQuery = params.get("q");
if (initialQuery) elements.query.value = initialQuery;
const initialSort = params.get("sort");
if (["best", "date", "visits", "alpha"].includes(initialSort)) elements.sort.value = initialSort;
const initialOrder = params.get("order");
if (["asc", "desc"].includes(initialOrder)) elements.order.value = initialOrder;
const initialLimit = Number(params.get("limit"));
if ([30, 100, 250, 500].includes(initialLimit)) {
  elements.limit.value = String(initialLimit);
} else if (initialLimit > 0) {
  elements.limit.value = String([30, 100, 250, 500].find((value) => value >= initialLimit) || 500);
}
if (initialQuery) runSearch().catch((error) => {
  elements.status.textContent = error.message;
});
