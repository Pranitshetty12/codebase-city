# Progress

| Milestone | State |
| --- | --- |
| M1 Monorepo, CI, demo shop | done, tag `m1` |
| M2 City model, layout, risk | engine done, CLI moved into M4 |
| M3 Gate | **passed on CI**: hero CONFIRMED 5 of 5 with controls agreeing, noisy error and traffic spike confirm nothing |
| M4 Collector, fires, cause, replay, CLI | in progress |

**Next step:** correlator tests, report builder, CLI, API, then record all six incidents on CI
(`.github/workflows/record.yml`) and commit the reports for the interface.

Facts worth keeping: a small local Postgres container `cc-dev-pg` (port 55432) is used for quick local
recordings and belongs to this project. Containers with replay run on CI only. `fixtures/` holds the shop
history, the incidents and the engine-independent incident runner.
