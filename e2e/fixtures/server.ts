import { type ChildProcess, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";

export type AppServer = {
  skipReason?: string;
  stop: () => Promise<void>;
};

/** Own the server rather than accidentally testing an unrelated process on the same port. */
export async function startServer(baseURL: string): Promise<AppServer> {
  const url = new URL(baseURL);
  const mode = process.env.E2E_MODE ?? "preview";
  const host = process.env.PLAYWRIGHT_HOST ?? (process.env.CI ? "0.0.0.0" : url.hostname);
  const port = Number(url.port || (url.protocol === "https:" ? 443 : 80));
  const unavailable = (detail: string): AppServer => ({
    skipReason: `Cannot start E2E ${mode} server at ${baseURL}: port ${port} is unavailable (${detail}). Stop the other server or choose PLAYWRIGHT_PORT.`,
    stop: async () => {},
  });

  const portError = await new Promise<Error | undefined>((resolve) => {
    const probe = createServer();
    probe.once("error", resolve);
    probe.listen(port, host, () => probe.close(() => resolve(undefined)));
  });
  if (portError) return unavailable(portError.message);

  let child: ChildProcess;
  let closed = Promise.resolve();
  let spawnError: Error | undefined;
  let output = "";
  let command = "";
  let serving = false;

  const start = (args: string[]) => {
    command = `bun ${args.join(" ")}`;
    spawnError = undefined;
    output = "";
    child = spawn("bun", args, {
      detached: process.platform !== "win32",
      stdio: ["ignore", "pipe", "pipe"],
    });
    closed = new Promise((resolve) => child.once("close", () => resolve()));
    child.once("error", (error) => (spawnError = error));
    const capture = (chunk: Buffer) => (output = (output + chunk.toString()).slice(-8_000));
    child.stdout?.on("data", capture);
    child.stderr?.on("data", capture);
  };

  const stop = async () => {
    if (!child?.pid) return;
    const signal = (force: boolean) => {
      try {
        if (process.platform === "win32") {
          // Bun/Vite may have children, so terminate the whole tree on Windows too.
          spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" }).once("error", () => child.kill());
        } else {
          process.kill(-child.pid!, force ? "SIGKILL" : "SIGTERM");
        }
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
      }
    };
    signal(false);
    const timer = setTimeout(() => signal(true), 3_000);
    try {
      await closed;
    } finally {
      clearTimeout(timer);
    }
  };

  const failure = (reason: string) => new Error(`E2E server at ${baseURL}: ${command} ${reason}.\n${output}`);
  const waitUntil = async (ready: () => boolean | Promise<boolean>, timeout: number) => {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      if (spawnError) throw failure(`could not start: ${spawnError.message}`);
      const exitStatus = child.exitCode ?? child.signalCode;
      if (await ready()) return;
      if (exitStatus !== null) throw failure(`exited early (${exitStatus})`);
      await delay(100);
    }
    throw failure(`timed out after ${timeout / 1_000}s`);
  };

  try {
    // CI already builds and downloads dist/; smoke-test that exact artifact rather than rebuilding it.
    if (mode === "preview" && !(process.env.CI && existsSync("dist/index.html"))) {
      start(["run", "build"]);
      await waitUntil(() => child.exitCode === 0, 120_000);
      await stop();
    }

    serving = true;
    start(["run", mode === "dev" ? "dev" : "preview", "--host", host, "--port", String(port), "--strictPort"]);
    await waitUntil(async () => {
      try {
        const response = await fetch(baseURL, { signal: AbortSignal.timeout(1_000), redirect: "error" });
        await response.body?.cancel();
        return response.ok;
      } catch {
        return false;
      }
    }, 30_000);
    return { stop };
  } catch (error) {
    await stop();
    // Also handle another process taking the port between our preflight and Vite's bind.
    if (serving && /EADDRINUSE|listen EACCES|listen EPERM|Port \d+ is already in use/i.test(output)) return unavailable(output.trim());
    throw error;
  }
}
