# Feature Research

This project overlaps with several classes of existing history tools:

- Fuzzy history launchers focus on fast address-bar recall, ranking by relevance, recency, and visit count.
- History managers add day/hour filters, deletion tools, export, domain blocking, and calendar views.
- Search-across-history/bookmarks/tabs extensions combine multiple browser surfaces into one launcher.
- Full-text history tools index page bodies and PDFs for deeper recall.
- Newer AI history tools add local or configurable semantic search, screenshots, notes, pins, and topic grouping.

Useful next features for Better History Search:

1. Time filters: `after:2026-01-01`, `before:2026-06-01`, `last:7d`, and day/hour grouping in the options page.
2. Domain filters: `site:github.com`, `domain:openai.com`, and persistent domain excludes.
3. Body text indexing: optional full-page text capture with per-domain controls and size limits.
4. Open tabs and bookmarks: include active tabs and bookmarks in the same omnibox result set, clearly labeled.
5. Tags, pins, and notes: local annotations for pages that matter.
6. Search result actions: copy URL, pin, delete page from archive, delete from Chrome history, block domain.
7. Backup automation: periodic save to the configured SQLite backup file while the options page is open, plus explicit restore warnings.
8. Import/export formats: CSV, JSONL, and compatibility importers for other history extensions.
9. Privacy controls: never-index domain list, pause indexing, incognito exclusion notes, and metadata capture toggles.
10. Semantic search: optional local embeddings for "I remember the idea, not the title" queries, kept strictly on device.
11. Timeline and analytics: domain stats, browsing cadence, visit heatmaps, and retention summaries.
12. Keyboard UX: commands such as `!more`, `!options`, `!reimport`, and result actions in the options page.

Research notes from June 2026:

- Chrome's omnibox API does not expose keyboard highlight movement, so the extension cannot detect when the user navigates to the last suggestion. The current "Show more results" row is the reliable API-supported alternative.
- Chrome Web Store packages are ZIP files with `manifest.json` at the ZIP root.
- Chrome requires a 128x128 PNG extension icon in the ZIP and at least a small 440x280 promotional image for store listing assets.
- Direct arbitrary filesystem writes require user-granted File System Access handles. MV3 service workers cannot use a DOM file picker, so the live database stays in extension storage and the user-selected `.sqlite` file is implemented as backup/restore.
