# Evaluation

This is an **author-made benchmark**. The numbers are in [EVALUATION_TABLES.md](EVALUATION_TABLES.md), which
`node evaluation/tables.mjs` writes from `evaluation/results`.

## Incidents

48 incidents: 32 for development, 16 held out, 16 of the 48 without a real fault. Each runs the real shop on
real Postgres under generated load, deploys three to six commits at once, and records real OpenTelemetry spans.
At most one commit carries the change. Incidents without a fault are traffic spikes, quiet deploys, bots that
get 400 and 404, errors that are handled, and slower but working code.

The held-out incidents were written before the engine was frozen, were never run before that, and are run once.
The frozen engine is tagged `engine-freeze`.

## Truth

`evaluation/truth/truth.mjs` shares no code with the engine. It starts the shop at every commit of an incident,
sends the load and counts what clients were answered. The first commit where requests begin to fail is the cause.
It uses no traces and no syntax trees. The engine never reads it.

## Baselines

Newest commit in the deploy, the commit and file with the most changed lines, the commit that touched the top
stack frame, and the commit that touched the file with the most errors.

## Risk score

Weights were chosen before any backtest and not changed after it. The last quarter of each history is the future.
`evaluation/backtest/later_fixes.py` finds later fixes with its own reading of git. Baselines are lines of code,
commit count and random. Intervals are 1,000 bootstrap samples.

Repositories: honojs/hono and colinhacks/zod, both MIT, named before the first run, and the author's own
butterfly-effect. No other repository was tried.

## Running it again

```
gh workflow run evaluation.yml -f set=dev        # or held-out
node evaluation/backtest/run.mjs evaluation/results/backtest.json name=path ...
node evaluation/tables.mjs
```
