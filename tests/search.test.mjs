import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { parseQuery, rankRecords } = require("../src/search.js");

assert.deepEqual(parseQuery("design -github"), {
  include: ["design"],
  exclude: ["github"],
  sort: "best",
  direction: "",
  limit: 0
});

assert.deepEqual(parseQuery("design -github sort:visits order:asc limit:50"), {
  include: ["design"],
  exclude: ["github"],
  sort: "visits",
  direction: "asc",
  limit: 50
});

const records = [
  {
    title: "Design Systems Handbook",
    url: "https://example.com/design-systems",
    domain: "example.com",
    last_visit_time: Date.now(),
    visit_count: 4
  },
  {
    title: "GitHub design issue",
    url: "https://github.com/acme/design",
    domain: "github.com",
    last_visit_time: Date.now(),
    visit_count: 30
  },
  {
    title: "Dense indexing notes",
    url: "https://notes.example.test/dsgn",
    domain: "notes.example.test",
    last_visit_time: Date.now() - 86400000,
    visit_count: 1
  }
];

const positive = rankRecords(records, "design", 10);
assert.ok(positive.some((record) => record.domain === "example.com"));
assert.ok(positive.some((record) => record.domain === "github.com"));

const excluded = rankRecords(records, "design -github", 10);
assert.ok(excluded.length >= 1);
assert.equal(excluded[0].domain, "example.com");
assert.ok(!excluded.some((record) => record.domain === "github.com"));

const fuzzy = rankRecords(records, "dsgn", 10);
assert.ok(fuzzy.some((record) => record.url.includes("dsgn")));

const byVisits = rankRecords(records, "design sort:visits", 10);
assert.equal(byVisits[0].domain, "github.com");

const byAlpha = rankRecords(records, "design sort:alpha", 10);
assert.equal(byAlpha[0].title, "Dense indexing notes");

const byOldest = rankRecords(records, "dsgn sort:date order:asc", 10);
assert.equal(byOldest[0].domain, "notes.example.test");
