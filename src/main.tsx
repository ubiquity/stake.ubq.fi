import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { grid } from "./the-grid";
import { ToastProvider } from "./ui/toast";
import "./css/toast.css";
import { initializeRpcRuntime } from "./utils/rpc-runtime";

const rootElement = document.getElementById("root");
const gridElement = document.getElementById("grid");

if (!rootElement) {
  throw new Error("Could not find root element to mount React app");
}

if (!gridElement) {
  console.warn("Could not find grid element for background animation");
}

const root = createRoot(rootElement);

async function bootstrap() {
  await initializeRpcRuntime();
  // The wallet providers (and the app) load only after the RPC selection is
  // ready: the wagmi config resolves RPC endpoints at import time, and
  // keeping the providers out of the static import graph keeps `wagmi` /
  // `viem` / `@tanstack/react-query` out of the bootstrap chunk.
  const { Providers } = await import("./providers.tsx");
  const { default: App } = await import("./App.tsx");

  root.render(
    <StrictMode>
      <ToastProvider>
        <Providers>
          <App />
        </Providers>
      </ToastProvider>
    </StrictMode>
  );
}

function renderBootstrapError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  console.error("[bootstrap] Unable to initialize the RPC runtime", error);

  root.render(
    <StrictMode>
      <section id="bootstrap-error" style={{ padding: "20px" }}>
        <h1>Unable to start Ubiquity Staking</h1>
        <p>RPC initialization failed: {message}</p>
      </section>
    </StrictMode>
  );
}

void bootstrap().catch(renderBootstrapError);

if (gridElement) {
  grid(gridElement, () => document.body.classList.add("grid-loaded"));
}
