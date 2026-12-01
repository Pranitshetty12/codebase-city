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

## What happened on the held-out set

It was run once, with the engine at tag `engine-freeze`. Nothing in the engine was changed after it.

- **Two faults were missed**, h01 and h08. Both had fewer than 20 earlier requests on their route and fewer than 10
  failures. With so little before, the engine has no baseline and asks for 10 failures before it speaks
  (`FIRE.minBaseline` in `correlator/src/fires.ts`). A looser rule would have found both. It was not loosened,
  because that would be tuning on held-out data. A local recording made afterwards, only to understand the misses,
  showed the cause and the commit were readable in the traces.
- **One claim was missed by the short truth run**, h04: 2 failures in 12 seconds where 3 are needed. As the rules
  say, it was run again with 40 seconds of load before it was judged, and it is a fault on the commit the engine had
  confirmed. The first answer is kept in `evaluation/results/first-truth`. The same happened to d12.
- **The error count list does well** on this set. When one file throws all the errors, counting errors finds the
  commit. It cannot confirm, and it names the true file first much less often.
- **h07** only shortened a deadline. The replay confirmed the right commit even though the slow function was
  elsewhere.
