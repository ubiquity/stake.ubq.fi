# CI optimization report

## Checklist

- [x] Read repository guidance, workflow files and public run history.
- [x] Add pull-request CI, classify changes and preserve verification.
- [x] Filter Cloudflare deploys and finish runner optimizations.
- [ ] Validate workflows, change detection, and repository checks locally.
- [ ] Record the final savings estimate and any owner follow-up.

## Baseline inventory

The starting commit is `50d4c16` on `development`. The checkout has a README with build and hosting instructions and no `AGENTS.md`, separate CI documentation, local composite actions, or CI scripts. The public workflow registry lists all four names as active. Only CI and Cloudflare Deploy have workflow files on `development`.

| Workflow | Baseline triggers | Jobs, runners and work | Approximate runner time |
| --- | --- | --- | --- |
| CI (`ci.yml`) | Every push and manual dispatch on `development`'s workflow definition. A public PR run used a branch-specific revision. | Four `ubuntu-latest` jobs. `lint` runs ESLint, `unit` runs Bun tests, `build` builds Vite for prod and uploads `dist`, and `e2e` uses that artifact to run both Chromium smoke tests. Each installs dependencies. | Successful public jobs took 11–21 s for lint, 12–17 s for unit, 14–20 s for build, and 37–86 s for e2e. The five sampled successes used 82–132 combined runner seconds per run. |
| Cloudflare Deploy (`cloudflare-deploy.yml`) | Push to `development` and manual dispatch. | One `ubuntu-latest` job, `deploy`, installs Bun and Deno dependencies, then builds the prod Vite SPA and deploys to Cloudflare Workers when the existing deployment credential is available. | 27 s when build and deploy were skipped, 31 s on a failed deploy attempt. No complete successful deployment timing was available in this sample. |
| Deno Deploy (`deno-deploy.yml`) | The last revision on `development` ran on push and manual dispatch. Older revisions also ran on PRs. Removed from `development` by `2011dad` when Cloudflare took over. | `deploy / Deno Deploy` via the Ubiquity reusable workflow, on `ubuntu-22.04` in sampled jobs. Installed dependencies with Deno, built and staged the SPA and its Deno entry point, then attempted publication. | 19–30 s in sampled failed jobs. |
| Deploy (`deploy.yml`, present on `main`) | Pushes to `main` and PRs targeting `main`. The file is absent from `development`. | One `ubuntu-latest` job named `Deploy`. Sets up Deno and Node, installs with Bun, builds Vite, and publishes `dist` through Deno deployctl. | 9–14 s in sampled failed jobs. |

Timings are whole-job elapsed seconds from the public Actions jobs API. The workflow registry, branch contents and run history account for the difference between registered workflows and files on the default branch. [Workflow registry](https://api.github.com/repos/ubiquity/stake.ubq.fi/actions/workflows?per_page=100) · [Recent runs](https://api.github.com/repos/ubiquity/stake.ubq.fi/actions/runs?per_page=30) · [CI jobs on the starting commit](https://api.github.com/repos/ubiquity/stake.ubq.fi/actions/runs/38306445597/jobs) · [Historical Deploy definition on main](https://github.com/ubiquity/stake.ubq.fi/blob/main/.github/workflows/deploy.yml)

## CI changes

CI runs on every PR, including drafts, with an unconditional `changes` check. Push runs are limited to `development` and tags. Overlapping runs for the same PR or branch are cancelled. Manual dispatches and tag pushes run all commands.

For PRs, `changes` compares the checked-out PR merge commit against its first parent, the base of the exact tree tested. For `development` pushes, it compares the before and after trees so a multi-commit push is covered. It uses a full checkout for the comparison, dispatches all checks when the base or diff is unavailable, and counts both sides of renames. Verification jobs use shallow checkouts with no stored credentials.

The `lint` job runs ESLint and the full Bun suite according to separate path outputs. The `build` job runs the prod build, uploads the existing `dist` artifact, then downloads it into an empty `dist` directory for both Chromium tests. It uses Ubuntu 24.04 because the locked Playwright release fails to install Chromium on Ubuntu 26.04, the current `ubuntu-latest` image. The two jobs each install from the frozen lockfile with a Bun package download cache keyed to the runner, Bun revision, lockfile and package configuration. Checks build and test fresh on each applicable run. The Chromium install still includes system dependencies. [GitHub runner images](https://github.com/actions/runner-images#available-images) · [Playwright browser caching guidance](https://playwright.dev/docs/ci#caching-browsers)

The old `unit` check is covered by `lint`, and the old `e2e` check is covered by `build`. The `lint` and `build` names are unchanged. The two jobs can run independently so a unit failure still allows build and Chromium checks to report.

Bun's affected-test mode was tried on the checkout and in isolated Git comparisons. It selected the component tests for `src/components/button.tsx` and `src/components/pool-display.tsx`, but selected zero tests for an isolated `tests/setup.ts` change. That file is preloaded for every suite. The pool suite also registers module mocks in the shared process. CI uses the full unit suite for applicable PRs and default-branch pushes. Both Chromium tests use the same built SPA, so they run together.

## Cloudflare Deploy changes

Documentation-only, unit-test-only, Chromium-test-only and ESLint-config-only pushes are filtered out. Application code, lockfiles, shared configuration, Wrangler configuration and workflow changes are still eligible. Manual dispatch remains available on demand. The deploy job uses non-cancelling concurrency for the worker and retains the existing install, build, publish and credential condition. Bun and Deno cache package downloads using lockfile and configuration keys. Checkout is shallow and leaves no credentials behind.

Job timeouts are 3 minutes for the diff, 5 minutes for lint and unit, 8 minutes for build and Chromium, and 10 minutes for Cloudflare to allow for the publish call. These allow headroom over the public job durations. The two workflows have no scheduled triggers or matrices.
