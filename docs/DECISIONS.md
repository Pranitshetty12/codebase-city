# Decisions

Each entry says what was chosen and why.

1. **Reused code.** The Docker sandbox, dependency image builder, tar writer and safe git reader started
   from the author's own `butterfly-effect` repository and were changed for this project.
2. **TypeScript 6.0.3, not 7.** TypeScript 7 is the native port and does not ship the JavaScript compiler
   API the analyzer needs.
3. **Prisma 7.10, not 8.** The newest tag of Prisma 8 is a release candidate.
4. **OpenTelemetry 2.2 / 0.207.** `@prisma/instrumentation` 7 depends on instrumentation 0.207, so every
   OpenTelemetry package in the shop is pinned to the matching line.
5. **SQLite comes from Node.** `node:sqlite` is built in, so there is no native module to compile.
6. **OTLP/HTTP JSON only.** Protobuf is answered with 415 and a sentence that says what to change.
7. **Request bodies are dropped by default.** A project can list fields to keep for replay in
   `codecity.config.json`. Everything else in a body is replaced before it is stored.
8. **The demo history is a fixture.** `scripts/shop-history.mjs` builds a separate git repository with
   scripted authors and dates. The history of this repository itself is never backdated.
9. **Containers, recordings and evaluation run on GitHub Actions.** The development machine has 8 GB and
   is shared. CI runs on `main` and by hand on milestone branches to save free minutes.
10. **Skills.** The brief says not to ask questions, so design choices are recorded here and in DESIGN.md
    in place of an interactive brainstorm.
11. **Syntax trees without types.** Faster, works on any commit without installing packages, and every guess is
    labeled with its confidence.
12. **Block layout.** A treemap moves everything when one file changes. Blocks of nine lots never move survivors.
13. **2D where it is faster.** Risk opens as a list, requests as ordered steps, findings as a sentence. The model
    opens for the one question it answers best: how it is all laid out.
14. **The plan is the same scene seen from above**, so that changing the view is a morph and not a second renderer.
15. **The engine was frozen at `engine-freeze`.** Two held-out misses were left as they are.
16. **Nothing was cut** from the list of optional items. The 5,000 building model has frames over 50 ms and says so.
