# Browser smoke tests

The two Playwright tests run in Chromium only: `loads-homepage` checks the title,
root, and home heading; `connect-wallet-visible` checks the accessible **Connect
Wallet** button without clicking it. No wallet, extension, RPC key, Anvil node, or
external service is required.

## Setup

With Bun installed, install the locked dependencies and Chromium once:

```bash
bun install --frozen-lockfile
bunx playwright install chromium
```

On Linux CI hosts that also need browser system libraries, use
`bunx playwright install --with-deps chromium` instead.

## Run

```bash
# Default: build dist/ and start Vite preview at http://127.0.0.1:4173
bunx playwright test
E2E_MODE=preview bunx playwright test

# Start bun run dev at http://127.0.0.1:5173
E2E_MODE=dev bunx playwright test

# Equivalent scripts, or Playwright's interactive UI
bun run e2e
bun run e2e:ui
```

The worker fixture in `e2e/fixtures/server.ts` starts and stops its own server,
waits up to 30 seconds for HTTP readiness, and allows up to 120 seconds for a
preview build. In CI, an existing `dist/index.html` is used without rebuilding so
the downloaded build artifact is what gets tested; if absent, the fixture builds
it. CI runs headless. Build failures, server crashes, and readiness timeouts fail
the suite with captured server output.

Stop an already-running dev/preview server first: an occupied or inaccessible port
skips both tests with an explicit diagnostic rather than testing an unrelated
server. Set `PLAYWRIGHT_PORT=4273` to select another port. The existing
`PLAYWRIGHT_BASE_HOST`, `PLAYWRIGHT_HOST` (bind address), and
`PLAYWRIGHT_BASE_URL` overrides remain available; the URL must point to the local
server. CI defaults to binding `0.0.0.0`, with the browser using `127.0.0.1`.

Before each navigation, the suite blocks all non-origin requests, local RPC
requests, non-static HTTP methods, and WebSockets. Service workers are disabled
so they cannot bypass interception. Only local page/assets are served; expected
RPC health warnings do not affect these disconnected-wallet smoke checks.
