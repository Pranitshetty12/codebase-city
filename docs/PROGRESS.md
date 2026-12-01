# Progress

| Milestone | State |
| --- | --- |
| M1 Monorepo, CI, demo shop | done, tag `m1` |
| M2 City model, layout, risk | done, tag `m2` |
| M3 Gate | passed, tag `m3`: hero CONFIRMED 5 of 5, noisy error and traffic spike confirm nothing |
| M4 Collector, fires, cause, replay, CLI | done, tag `m4` |
| M5 Design system, API, findings, incident | done, tag `m5` |
| M6 City, landing, time travel, other screens | done, tag `m6` |
| M7 Action, security, accessibility, performance | done, tag `m7` |
| M8 Evaluation | done, tag `m8`. Engine frozen at `engine-freeze`, held-out run once |
| M9 Polish, docs, demo | done, tag `v1.0.0` |

**Next step:** nothing is open. The repository is private. Making it public, deploying or deleting the milestone
branches needs the owner's word.

Notes
- The `m4` tag sits on `m5-findings` two documents after the end of M4, because a branch switch failed on a changed
  lockfile. The merge of M4 into `main` followed. The tag was left alone, since moving it would rewrite the remote.
- Recordings, replay, evaluation and the clip run on GitHub Actions by hand: `record.yml`, `evaluation.yml`, `clip.yml`.
- A small local Postgres container `cc-dev-pg` was used for quick recordings and can be removed.
