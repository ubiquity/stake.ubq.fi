import { expect, test as base } from "@playwright/test";
import { type AppServer, startServer } from "./fixtures/server";

const test = base.extend<object, { appServer: AppServer }>({
  appServer: [
    // Playwright requires destructuring here, even though no built-in worker fixture is needed.
    // eslint-disable-next-line no-empty-pattern
    async ({}, use, workerInfo) => {
      const server = await startServer(workerInfo.project.use.baseURL!);
      try {
        await use(server);
      } finally {
        await server.stop();
      }
    },
    { scope: "worker", timeout: 180_000 },
  ],
});

test.beforeAll(({ appServer }) => {
  if (appServer.skipReason) console.warn(`[e2e] ${appServer.skipReason}`);
  test.skip(!!appServer.skipReason, appServer.skipReason);
});

test.beforeEach(async ({ context, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  // Allow only local static assets. Block every RPC/relay host, including custom or future fallbacks.
  await context.route("**/*", (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const isStaticAsset = ["GET", "HEAD"].includes(request.method()) && url.pathname !== "/rpc" && !url.pathname.startsWith("/rpc/");
    return url.origin === origin && isStaticAsset ? route.continue() : route.abort();
  });
  await context.routeWebSocket("**/*", (socket) => socket.close());
});

test("loads-homepage", async ({ page }) => {
  await page.goto("/");

  // Folded legacy "renders landing page" assertion, kept so no existing coverage is dropped.
  await expect(page.locator("body")).toBeVisible();
  await expect(page).toHaveTitle(/stake|staking/i);
  await expect(page.locator("#root")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: /ubiquity\s+staking/i })).toBeVisible();
});

test("connect-wallet-visible", async ({ page }) => {
  await page.goto("/");

  // Assert the connect trigger renders without clicking it, so no wallet or relay connection is attempted.
  await expect(page.getByRole("button", { name: /connect/i })).toBeVisible();
});
