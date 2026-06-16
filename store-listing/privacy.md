# Privacy Notes

Better History Search is designed as a local-first browser history archive.

## Data Stored

- Visited page URLs
- Page titles
- Domains
- Favicons
- Visit counts
- Typed counts
- First and last visit times
- Basic page metadata such as description, keywords, author, canonical URL, and Open Graph fields when available
- Optional external `.sqlite` backup file chosen by the user

## Data Transfer

The extension does not send browsing history, URLs, metadata, or the SQLite archive to any remote server.

## Optional File Access

The options page can save a copy of the SQLite archive to a user-selected file and restore from a user-selected SQLite file. Chrome prompts for access through the File System Access API. The live extension database remains in Chrome extension storage; the external file is a backup and restore location.

## Remote Code

No remote code is loaded. SQLite runs through the bundled `sql.js` WebAssembly files in `vendor/`.

## Third Parties

No analytics, advertising SDKs, tracking pixels, or third-party network services are used.
