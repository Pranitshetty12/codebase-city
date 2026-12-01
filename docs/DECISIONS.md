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
