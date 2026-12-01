# Codebase City

![Checkout answers, a commit goes out, one building catches fire, and the finding names the confirmed cause. Then the whole city with everything on.](docs/images/clip.webp)

Codebase City reads a repository and its OpenTelemetry traces, and says in one sentence what is failing, which
commit caused it, whether that is proved, and what to do first. Then it shows you where, as a model of the code:
districts are folders, buildings are files, lit windows are real requests, fire is code that fails more than its
own normal, cracks are risky code, and fog is what it does not know.

The clip is recorded real output from a demo shop made for this project.

## Start

Needs Node 24. One command installs, builds and opens on recorded incidents:

```
node start.mjs
```

Then open http://localhost:4500. The [two minute demo](docs/DEMO_SCRIPT.md) says what to click.

On your own project (TypeScript, Fastify, Prisma, Postgres, React, Vitest, OpenTelemetry):

```
pnpm codecity serve --repo ../my-shop                       # receives OTLP/HTTP JSON and opens the city
pnpm codecity findings --repo ../my-shop --spans spans.sqlite --replay
pnpm codecity risk main my-branch --repo ../my-shop         # exit 0, 1 or 2
```

Or in a pull request, as a job summary with nothing uploaded:

```yaml
- uses: Pranitshetty12/codebase-city@v1.0.0
  with: { base: '${{ github.event.pull_request.base.sha }}' }
```

## What it answers

| Question | Answer |
| --- | --- |
| What is failing, since when, for whom? | An error rate above that code's own baseline, grouped by where the error starts |
| Which commit, and is that confirmed? | Suspects ranked with reasons, then the failing request replayed in sealed containers on the commit and its parent |
| Which five files are riskiest? | Churn, past fixes, complexity, owners and missing tests, every part shown |
| Does this change touch risky code? | Burning, cracked, busy or unknown, in the CLI and in pull requests |
| Where does this request go? | Building by building, with observed kept apart from inferred |

**CONFIRMED** means: it fails on the commit and passes on its parent, 5 of 5, in new processes with new identical
databases, after each version agreed with itself. Otherwise the label is LIKELY, UNSTABLE, UNKNOWN or NO SIGNAL.
Nothing is ever called safe or healthy.

## Results

An author-made benchmark: 48 injected incidents on a real running shop, judged by an independent program that shares
no code with the engine. The held-out set was run once, after the engine was frozen.

| | Development (32) | Held out (16) |
| --- | --- | --- |
| True commit ranked first | 20 of 20 | 9 of 11 (52% to 95%) |
| Confirmed by replay, right commit | 20 of 20 | 9 of 11 |
| False confirmations | 0 | 0 |
| No finding where there was no fault | 12 of 12 | 5 of 5 |
| Generated tests that fail on the commit and pass on its parent | 20 of 20 | 9 of 9 |

Read these too:

- A plain error count ranked the held-out commit first in **10 of 11, more than this engine did**. It confirms nothing.
- The two held-out misses had too few earlier requests for a baseline. They were not fixed afterwards, because that
  would be tuning on held-out data.
- The **risk score** finds files that get fixed later with AUC 0.88 on hono and 0.86 on zod. It beats a commit count
  there, with intervals above zero. It does **not** significantly beat lines of code anywhere.
- About 22% of spans could not be mapped to code, and every screen says so.
- **Layout drift:** no file that stayed has moved, over 50 commits of three repositories.
- **Smoothness** on a GTX 1650 at 120 Hz with 1,400 moving requests: median gap 8.3 ms at every size. Worst frame
  41.6 ms at 500 and 2,000 buildings, and 108 ms at 5,000.

All tables: [EVALUATION_TABLES.md](docs/EVALUATION_TABLES.md). Method: [EVALUATION.md](docs/EVALUATION.md).

## Limits

- One stack, one service at a time, syntax only. See [ANALYSIS_LIMITS.md](docs/ANALYSIS_LIMITS.md).
- Faults in the benchmark are single small commits written by the author. Configuration, data and infrastructure
  faults have no commit and end as UNKNOWN.
- Replay uses the project's seed. A fault that needs production data stays LIKELY.
- Human speed is not measured yet.

## How it is built

TypeScript throughout: compiler API, git objects, an OTLP receiver, SQLite, Fastify, Docker for replay, React, Tailwind,
Motion and instanced Three.js. No LLM and no API key. Start with [ARCHITECTURE.md](docs/ARCHITECTURE.md), then
[THREAT_MODEL.md](docs/THREAT_MODEL.md), [DESIGN.md](docs/DESIGN.md), [DECISIONS.md](docs/DECISIONS.md),
[POLISH.md](docs/POLISH.md) and [INTERVIEW.md](docs/INTERVIEW.md).

```
pnpm typecheck
pnpm test                                          # unit and property tests
pnpm --filter @codecity/web exec playwright test   # browser and accessibility tests
pnpm test:container                                # sandbox and the hero incident, needs Docker and Postgres
node scripts/mutants.mjs                           # breaks critical rules, expects the tests to notice
node evaluation/tables.mjs                         # regenerates every table
```

MIT license.
