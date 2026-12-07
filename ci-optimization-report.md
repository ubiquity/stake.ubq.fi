# CI optimization report

## Checklist

- [x] Read repository guidance, workflow files and public run history.
- [x] Add pull-request CI, classify changes and preserve verification.
- [x] Filter Cloudflare deploys and finish runner optimizations.
- [x] Validate workflows, change detection, and repository checks locally.
- [x] Record the final savings estimate and any owner follow-up.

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

The consolidated jobs retain the `lint` and `build` names. The old `unit` check is covered by `lint`, and the old `e2e` check is covered by `build`. The two jobs can run independently so a unit failure still allows build and Chromium checks to report.

Bun's affected-test mode was tried on the checkout and in isolated Git comparisons. It selected the component tests for `src/components/button.tsx` and `src/components/pool-display.tsx`, but selected zero tests for an isolated `tests/setup.ts` change. That file is preloaded for every suite. The pool suite also registers module mocks in the shared process. CI uses the full unit suite for applicable PRs and default-branch pushes. Both Chromium tests use the same built SPA, so they run together.

## Cloudflare Deploy changes

Documentation-only, unit-test-only, Chromium-test-only and ESLint-config-only pushes are filtered out. Application code, lockfiles, shared configuration, Wrangler configuration and workflow changes are still eligible. Manual dispatch remains available on demand. The deploy job uses non-cancelling concurrency for the worker and retains the existing install, build, publish and credential condition. Bun and Deno cache package downloads using lockfile and configuration keys. Checkout is shallow and leaves no credentials behind.

Job timeouts are 3 minutes for the diff, 5 minutes for lint and unit, 8 minutes for build and Chromium, and 10 minutes for Cloudflare to allow for the publish call. These allow headroom over the public job durations. The two workflows have no scheduled triggers or matrices.

## Example change sets

The CI columns apply to PRs and `development` pushes. The deploy column applies to `development` pushes. Cloudflare Deploy has no PR trigger.

| Change set | `changes` | `lint` | `build` | Cloudflare `deploy` |
| --- | --- | --- | --- | --- |
| Docs only, `README.md` | Runs | Skipped | Skipped | Filtered out |
| Component source, `src/components/button.tsx` | Runs | ESLint and full Bun suite | Prod build, artifact and both Chromium tests | Eligible |
| CI workflow, `.github/workflows/ci.yml` | Runs | ESLint and full Bun suite | Prod build, artifact and both Chromium tests | Eligible |
| Unit tests, `tests/setup.ts` | Runs | ESLint and full Bun suite | Skipped | Filtered out |
| Browser tests, `e2e/smoke.e2e.ts` | Runs | ESLint | Prod build, artifact and both Chromium tests | Filtered out |
| Deployment config, `wrangler.toml` | Runs | Skipped | Skipped | Eligible |
| Dependency lock, `bun.lock` | Runs | ESLint and full Bun suite | Prod build, artifact and both Chromium tests | Eligible |

## Local validation

- Official `actionlint` v1.7.12, verified against the release checksum. `actionlint -verbose -no-color .github/workflows/*.yml` exited 0 and reported `Found 0 errors in 2 files`.
- Both workflow files and the composite action parsed with PyYAML. `shellcheck .github/scripts/ci-changes.sh` and `git diff --check` exited 0.
- The classifier passed 18 disposable Git cases, including the examples above, changed PR base content, a source file moved into docs, nested docs with an unusual filename, missing base history, a multi-commit default push, a tag, and manual dispatch. The Cloudflare ignore globs were checked against eight change sets, including mixed docs and deploy configuration.
- With Node 22.23.5 and Bun 1.4.0, `bun install --frozen-lockfile` and `bun run lint` passed, and `bun test` passed all 48 tests across seven files. The affected-mode probe is documented above.
- In an Ubuntu 24.04 container, `bun run build`, `bun x playwright install --with-deps chromium`, and `bun x playwright test --project chromium` passed. Both smoke tests ran. A local archive round trip populated an empty `dist` directory before the browser tests. GitHub's artifact service and cache were outside local validation.
- In a disposable checkout, the Cloudflare job's `bun install`, `deno install`, and `bun x --bun vite build --mode prod` passed. Wrangler publication requires the hosted deployment environment.

## Owner follow-up and estimated savings

If branch protection requires `unit`, replace it with `lint`. If it requires `e2e`, replace it with `build`. Add `changes` as a required check wherever these checks are required so a classifier failure blocks merging. No secret or deployment setting updates are needed for `development`. The legacy `Deploy` on `main` and the historical Deno Deploy workflow are accounted for in the inventory. Any maintenance of `main`'s deployment workflow belongs on that branch.

Estimated savings are about **0.3 runner-minutes per typical component-source PR update** and **10 runner-minutes per month** in an illustrative 20-update month. The five successful baseline runs had a median of 93 combined runner seconds. The estimate uses 7 seconds for `changes`, 19 seconds for the combined lint and unit job, and 48 seconds for the combined build and Chromium job, based on the public setup and execution times. That gives about 19 seconds saved per source update, 67 seconds per unit-only update, and 86 seconds per docs-only update. The monthly case assumes 16 source, two unit-only and two docs-only PR updates replacing prior feature-branch push runs. Deploy skips and cancellation savings are excluded. PRs that previously received no CI can add useful verification time.

## Post-merge fix

On the first `development` push after `fe27145`, the production build and upload succeeded. Run `47844047011` lists `dist` as artifact `16072585109`. The upload finished and the download failed in the same second. The error reported that exact artifact ID. [Failed build](https://github.com/ubiquity/stake.ubq.fi/actions/runs/47844047011/job/146715969187) · [Run artifacts](https://api.github.com/repos/ubiquity/stake.ubq.fi/actions/runs/47844047011/artifacts)

Both the parent and merged workflows supplied only `name: dist` and `path: dist` to `actions/download-artifact@v6`. The `repository` and `run-id` shown in the log are action defaults, used for cross-run lookup only when `github-token` is supplied. Here v6 resolved the name in the current run, then its download client queried the service by the returned ID and got an empty list. The merge moved the download from a dependent job onto the upload runner, immediately after local cleanup. That exposed the push to a reported artifact visibility race. PRs that select the build use the same steps. [Merge diff](https://github.com/ubiquity/stake.ubq.fi/commit/fe2714575b6dd77b75a184bb783fe2e12e3a0381) · [Action defaults](https://github.com/actions/download-artifact/blob/018cc2cf5baa6db3ef3c5f8a56943fffe632ef53/action.yml) · [Download implementation](https://github.com/actions/download-artifact/blob/018cc2cf5baa6db3ef3c5f8a56943fffe632ef53/src/download-artifact.ts) · [Upstream visibility report](https://github.com/actions/download-artifact/issues/505)

The fix restores the parent workflow's job boundary. The path-gated `bundle` job builds and uploads `dist`. After it finishes, `build` downloads the artifact on a fresh Ubuntu 24.04 runner and runs both Chromium tests against it. A bundle failure fails the existing `build` check, and a path-filter skip skips both jobs. This preserves the existing check name, event filters, concurrency and cached setup. Eligible builds now incur a second runner setup, so the earlier runner-minute estimate needs fresh hosted timings.

Official actionlint v1.7.12 passed both workflows with zero errors. Local classifier checks selected a workflow change and skipped a README-only change for both a `development` push and a PR merge. The next eligible hosted runs must confirm the artifact handoff and both Chromium tests on push and PR. Cloudflare publication was not exercised locally.
