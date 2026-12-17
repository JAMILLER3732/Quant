# Morphe Logger extension (Research Vault)

Don't load this folder directly: download it from the vault's **Morphe log** page (owner only).
That download fills in the vault address and a fresh owner API key (config.json) and the
vault's address in manifest.json. Then in Chrome: chrome://extensions > Developer mode >
Load unpacked > pick the unzipped folder, and reload your Morphe tab.

bridge.js is unchanged from the original PC logger. main.js is the same apart from running its
send and check-in on the Worker clock, so a hidden Morphe tab keeps logging at full speed. sw.js
now does the change detection that server.py did and sends the results to /api/vault/morphe/ingest.
