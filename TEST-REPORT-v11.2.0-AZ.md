# Glairen v11.2.0 — Test report

## Passed
- 26 Python static/unit tests passed.
- `node --check glairen-app.js` passed.
- `node --check glairen-db.js` passed.
- `node --check glairen-sw.js` passed.
- `node --check worker.js` passed.
- 20 Glairen v11 feature panels are present.
- 318 HTML IDs are unique.
- All 67 v11 JavaScript DOM references resolve to existing HTML IDs.

## Not run
- Full browser interaction test was not run because Chromium is not installed in this environment. The browser test is retained as `tests/browser_integration_glairen.py` for a machine with Playwright and Chromium installed.

## Important functional boundaries
- Multi-Agent is a structured three-role workflow sent as one model request, not three independent parallel agents.
- Creative Intelligence is a prompt library, not an image/video generator.
- Visual Workflow Engine creates a linear declarative workflow and exports JSON; it does not execute arbitrary code.
- AI Cost Intelligence is a manual local ledger, not automatic provider billing integration.
- Local AI requires a compatible local model server and browser CORS permission.
