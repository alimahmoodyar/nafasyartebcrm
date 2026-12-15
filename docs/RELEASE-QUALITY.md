# Local release checks

Install the managed pre-push check with `node scripts/install-mcp-hook.mjs` in each clone.
Use Node with SQLite, the project dependencies, Playwright and local Chrome (CHROME_BIN).
Build the outgoing client first with `node scripts/run-framework.mjs build` for current CSS.
The hook runs MCP including read protection and sales MCP checks, then
`node scripts/quality-gate.mjs`. Its coverage map is the inventory of blocking scenarios.
Extend that map for each confirmed regression and reconcile approvals with the outgoing diff.

The local simulation uses real warehouse route handlers with an isolated database and forwarded
HTTPS headers over a loopback request. It discards a successful response and retries the same order.
Browser tests exercise real forms with synthetic responses at 390 and 1280 pixels.
Set QA_IMAGES to an existing directory to inspect screenshots. Review the rendered result
and role behavior separately. The printer test uses a mock and QR decoding.
These checks do not certify a physical device, real IIS configuration or production data.

Warehouse helper failures emit warehouse_helpers_failure in the worker console.
Check method and status near the incident time. Repeated events are throttled.
For rollback review run `node scripts/prepare-rollback.mjs PREVIOUS_FULL_SHA` in a clean checkout.
This checks a reverse patch and stores it in the git directory. Review data compatibility,
preserve release controls, use a new version, rerun checks and get explicit release approval.
No automatic application, database recovery, reset or deployment.
