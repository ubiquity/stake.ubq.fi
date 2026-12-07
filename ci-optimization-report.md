# CI optimization report

## Checklist

- [x] Read repository guidance, workflow files and public run history.
- [ ] Add pull-request CI, classify changes and preserve verification.
- [ ] Filter Cloudflare deploys and finish runner optimizations.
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
