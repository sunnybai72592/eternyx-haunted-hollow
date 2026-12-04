# Cosmos Phase 03 — Navigation and camera views

Adds literal node search, focus selected/search result, fit all, three detail levels (overview below 60%, summary below 100%, detail at 100% and above), and up to 12 named camera bookmarks. Fit respects camera limits and explicitly reports when some nodes remain outside the viewport. Search uses title, kind, ID and inert reference, not external queries. Detail levels hide card body text but keep the inspector and accessible names.

Bookmarks are explicitly opened and saved as a separate governed Cosmos artifact (cosmos-camera-bookmarks-v1) within the current local scope. Existing spatial-world schema is unchanged. Bookmark CAS conflicts leave local edits intact; no silent replacement or automatic fallback. Camera positions are screen translations and zoom, not device-independent framing. Scope remains logical and browser-local, not encrypted or authenticated storage. Unsaved bookmarks share the existing unload warning; in-app navigation may still discard edits. No network, CRDT or backend changes.

Three new Node regression groups and extended desktop/mobile Chrome preview acceptance check fit limits, search, detail changes and persistent camera restore. No new dependencies or paid infrastructure.
