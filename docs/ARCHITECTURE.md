# Architecture

```
git objects ──> analyzer ──────────────┐
                (city model, layout,   │
                 history, risk)        ├──> correlator ──> replayer ──> api report ──> web, CLI, HTML, Action
OTLP/HTTP ──> collector ───────────────┘    (fires,        (Docker,
              (limits, redaction, SQLite)    causes)        controls, 5 + 5)
```

| Package | What it does | Start reading at |
| --- | --- | --- |
| `analyzer` | Reads one commit from git objects, parses every file with the TypeScript compiler API, and links files, routes, tables, components and features. Every link keeps file, line, reason and confidence. Also history, risk, layout and the merge check. | `src/model.ts` |
| `collector` | Receives OTLP/HTTP JSON, checks sizes and rates, redacts, stores in SQLite. | `src/receiver.ts` |
| `correlator` | Maps spans to buildings, groups failures by cause, finds fires against their own baseline, ranks suspect commits, decides labels. | `src/findings.ts` |
| `replayer` | Turns a failing trace into a request sequence, runs it in sealed containers on a commit and its parent, writes and runs a failing test. | `src/engine.ts` |
| `api` | Builds one JSON report that every surface shows, and serves it to this machine only. | `src/report.ts` |
| `cli` | `findings`, `risk`, `collect`, `serve`. | `src/main.ts` |
| `web` | React, Tailwind, Motion and Three.js. Draws only what the report says. | `src/App.tsx` |
| `demo-shop`, `fixtures` | The shop, its scripted history, incidents and load. | `fixtures/build.mjs` |
| `evaluation` | Incidents run through the engine, an independent truth program, baselines, backtest, tables. | `evaluation/run.mjs` |

## One failing request, end to end

1. The shop answers 500. Its SERVER span carries the route, the status, an exception with a stack, and the
   commit that was running (`vcs.ref.head.revision`).
2. The collector drops every attribute that is not on a list, hashes the session, keeps only the body fields
   the project listed for replay, and cuts stack paths to the repository.
3. The correlator finds the innermost failed span. Its exception type and the first frame in this repository
   are the cause. The message is shown but is not part of the identity.
4. For each cause it takes the requests on the affected routes in order and finds the stretch whose failure
   rate is most unlike the rest, by log likelihood. Below a fixed strength there is no fire.
5. Commits between the version that failed and the one before it are suspects. Points come from changing the
   function that threw, functions in the stack, functions next to it in the call graph, and functions that ran
   more in failing requests than in others. Every point keeps its reason.
6. The replayer sends the same visitor's requests again. If that does not bring the failure back, it sends the
   earlier requests to that part of the code too, for faults that build up.
7. Each version is run twice against itself. Only if both agree are five repeats run on each side, every one in
   a new process with a new copy of the same database.
8. `decideLabel` in `correlator/src/labels.ts` is the only place a label is made.

## Stable layout

The plane is divided into blocks of nine lots. A folder owns blocks and a file owns one lot. `nextLayout` takes
the previous layout and the next list of files: a file that stays keeps its lot, a file renamed inside its
folder keeps its lot, a new file takes a free lot in its folder's blocks, and a folder that runs out claims the
nearest free block. Survivors therefore never move. The price is empty lots, about 40% on the repositories
measured. Drift over 50 commits is in the evaluation tables.

## Drawing

Buildings are one instanced mesh. Windows, cracks and fog are drawn by the fragment shader from per-building
values, so 5,000 buildings cost one draw call. Moving requests are a second instanced mesh. Frames are drawn on
demand: when no tween, drag or playback is running, nothing is rendered, and a browser test checks it.
