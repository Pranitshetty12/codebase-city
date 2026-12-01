# Twenty hard questions

1. **How do you tell a fire from a noisy error?** `strongestStretch` in `correlator/src/fires.ts` compares the failure
   rate inside every stretch with the rest by log likelihood. A constant 8% has no stretch that stands out.
2. **Why group by type and frame and not by message?** Messages hold ids. `causeOf` uses the type and the first
   frame in the repository, and the message is only shown.
3. **What if the fault is in a wrapper every stack passes through?** Only the innermost frame in the repository is
   the cause. Outer frames earn points divided by depth in `rankCauses`.
4. **Why not trust the top suspect?** Ranking is correlation. `confirm.ts` replays on the commit and its parent.
5. **What do controls add?** If a version disagrees with itself, a difference between versions means nothing.
   `confirm` stops before the repeats and `decideLabel` answers UNSTABLE.
6. **Why five of five and not a statistic?** With five clean runs on both sides a coin flip passes about once in a
   thousand. The label must be easy to explain. Flaky faults become UNSTABLE, which is the honest answer.
7. **How can you replay when bodies are redacted?** The project lists fields to keep in `codecity.config.json`.
   Other fields keep only their type and are filled with neutral values that the page names. `plan.ts`.
8. **Ids differ between runs. How do later requests find their cart?** `harness/replay.mjs` swaps recorded ids for
   the ones this run returned.
9. **How did you confirm a leak that one request cannot show?** The second plan sends the earlier requests to that
   part of the code, up to the first failure. `makePlans`, mode `sequence`.
10. **A deadline fired. What is the cause?** The function with the most time of its own up to the deadline,
    `selfTime` in `traces.ts`. If only the deadline changed this can point at the wrong function.
11. **How does the layout stay put?** `nextLayout` is a fold over commits. Survivors keep lots by construction, and a
    property test checks it.
12. **What does stability cost?** Empty lots. `occupancy` measures it, about 60% used.
13. **How do you draw 5,000 buildings?** One instanced mesh with facades in the shader, `scene.ts`. Frames are drawn on
    demand.
14. **How do you know it is smooth?** `e2e/measure.mjs` uses a separate animation frame loop. The first version used
    the scene's own counter, which reported a placeholder while dragging, so it was replaced.
15. **Why SQLite and not a time series store?** One machine, a cap of 400,000 spans, no service to run.
16. **What stops a repository from attacking you?** See `THREAT_MODEL.md`. Git options, git objects only, allowlists.
17. **What stops a project from escaping replay?** `isolationFlags`, an internal network, and container tests that
    try to connect out, fork, fill memory and loop forever.
18. **Is the risk score any good?** The backtest is in the tables. It beats a commit count with the interval above
    zero on two of three repositories. Its lead over lines of code is not significant on any of them.
19. **What is weak about the evaluation?** The author wrote both the faults and the engine, and every fault is one
    small commit. The held-out set was frozen and run once, which limits tuning but not authorship.
20. **What would you build next?** Traces from several services, data-dependent replay from sampled rows, and a
    study with real people, because human speed is not measured.
