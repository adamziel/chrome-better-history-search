# Chrome Web Store Metadata

## Title

Better History Search

## Summary

Archive Chrome history locally in SQLite and search it from the address bar with fuzzy filters.

## Category

Productivity

## Language

English

## Detailed Description

Better History Search keeps a local SQLite archive of your browsing history so useful pages remain searchable even when Chrome's built-in history becomes hard to use.

Main features:

- Search from the address bar with the `h` keyword.
- Fuzzy match titles, URLs, domains, and captured page metadata.
- Exclude terms with `-github` style filters.
- Sort by best match, newest visit, visit count, or alphabetically.
- Increase results with `limit:50` or open a larger results page.
- Preserve favicons, visit counts, typed counts, first visit time, and last visit time.
- Reimport Chrome history on demand.
- Save or restore an external `.sqlite` backup file using a user-chosen file location.
- Runs locally and does not send browsing history to a remote service.

Example queries:

```text
h design -github
h sqlite sort:date
h design sort:visits limit:50
h docs sort:alpha order:asc
```

## Short Description For Releases

Local SQLite-backed Chrome history archive with fuzzy omnibox search.

## Support URL

https://github.com/adamziel/chrome-better-history-search/issues

## Homepage URL

https://github.com/adamziel/chrome-better-history-search

## Single Purpose

Better History Search stores and searches the user's browsing history locally so the user can find previously visited pages from the Chrome address bar and options page.

## Permission Justification

- `history`: imports existing Chrome history and records future visits.
- `tabs`: opens selected search results and observes completed page loads.
- `scripting`: reads basic metadata from completed pages when injection is allowed.
- `storage` and `unlimitedStorage`: persists the local SQLite archive and extension settings.
- `alarms`: chunks long-running history imports without blocking the service worker.
- `favicon`: displays stored page favicons in search results.
- `<all_urls>` host permission: allows metadata capture and favicon support for visited pages across sites.

## Data Use Disclosure

This extension handles web history and website content metadata. Data is stored locally in Chrome extension storage and optional user-selected SQLite backup files. The extension does not sell data, does not transfer data to third parties, and does not use data for purposes unrelated to history search.

## Test Instructions

1. Install the unpacked extension or the ZIP package.
2. Open the options page and click Reimport Chrome History.
3. Type `h`, then space or tab, in the address bar.
4. Search for a term from recent browsing history.
5. Try filters such as `-github`, `sort:visits`, `sort:date`, `sort:alpha`, and `limit:50`.
