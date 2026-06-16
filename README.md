# Better History Search

Local Chrome history archive with SQLite-backed omnibox search.

## Features

- Imports Chrome history into a local SQLite database powered by `sql.js`.
- Stores URL, title, domain, favicon URL, visit counts, typed count, first/last visit time, and metadata captured from future page loads.
- Adds the omnibox keyword `h`.
- Supports fuzzy positive terms and negative filters, for example `h design -github`.
- Supports result controls in the query: `sort:date`, `sort:visits`, `sort:alpha`, `order:asc`, and `limit:50`.
- Includes an options page with index stats, manual reimport, larger result sets, and SQLite backup/restore.

## Install From A Release

1. Download `chrome-better-history-search-v*.zip` from the latest GitHub release.
2. Unzip it into a stable local folder.
3. Open `chrome://extensions`.
4. Enable Developer mode.
5. Click Load unpacked and select the unzipped folder.

Chrome generally does not allow ordinary users to install arbitrary CRX files outside the Chrome Web Store. The release ZIP is intended for local unpacked installation and Chrome Web Store upload.

## Query Syntax

Type `h`, then space or tab, in the address bar.

```text
design -github
sqlite sort:date
docs sort:visits limit:50
api sort:alpha order:asc
```

Supported controls:

- `-term` excludes matches containing the term.
- `sort:date` sorts by last visit time.
- `sort:visits` sorts by visit count.
- `sort:alpha` sorts alphabetically.
- `order:asc` reverses date or visit sorts, and keeps alpha ascending.
- `limit:50` asks for more omnibox results, up to Chrome's practical dropdown limits.

## SQLite Storage

The live SQLite archive is stored inside Chrome extension storage through IndexedDB. This keeps it available to the Manifest V3 service worker when history events and omnibox searches arrive.

The options page can also save and restore an external `.sqlite` copy:

1. Open the options page.
2. Choose File under SQLite Backup.
3. Save Copy to write the current archive to that file.
4. Restore to replace the internal archive from a selected SQLite file.

Chrome prompts for file access through the File System Access API. The external file is a user-controlled backup/restore location; the active service-worker database remains in extension storage.

## Development

Chrome 149 no longer honors `--load-extension` in branded Chrome builds. Use the launcher, which uses Chrome's supported DevTools `Extensions.loadUnpacked` path:

```sh
cd /Users/admin/better-history-search
node scripts/open-in-chrome.mjs
```

The default playable profile is:

```text
~/better-history-chrome-profile
```

To point it at a different Chrome profile:

```sh
BHS_CHROME_PROFILE="$HOME/Library/Application Support/Google/Chrome" node scripts/open-in-chrome.mjs
```

The extension source is loaded from this directory:

```text
/Users/admin/better-history-search
```

Run tests:

```sh
npm test
```

Build a release ZIP:

```sh
npm run package
```

Regenerate Chrome Web Store imagery:

```sh
npm run assets
```

## Publishing Assets

Chrome Web Store metadata and images are in `store-listing/`:

- `store-listing/metadata.md`
- `store-listing/privacy.md`
- `store-listing/assets/promo-small.png`
- `store-listing/assets/promo-marquee.png`
- `store-listing/assets/screenshot-search.png`
- `store-listing/assets/screenshot-backup.png`
