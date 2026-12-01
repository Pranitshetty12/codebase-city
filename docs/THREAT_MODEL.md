# Threat model

Repositories and telemetry are untrusted. So is the code that replay runs.

| Threat | What stops it | Where it is tested |
| --- | --- | --- |
| A repository makes git run something (hooks, textconv, external diff, fsmonitor) | Fixed safe options, a minimal environment, `--no-ext-diff --no-textconv`, no network protocols | `analyzer/test/hostile.test.ts` |
| A revision name that is really an option | `--end-of-options` and a strict pattern | same |
| Path traversal in file names, imports or config | `pathProblem`, `joinPath`, config validation. Files are read from git objects and never from the working tree | same |
| Symbolic links | Skipped, never followed | `analyzer/src/model.ts` |
| Huge repositories or files | Limits on count, size and total, reported as skipped | same |
| XSS from file names, messages or traces | React text, escaped HTML, a strict content policy, Markdown escaped in job summaries | `api/test`, `cli/test`, `web/e2e` |
| Code injected through a generated test | Every value is a JSON literal with `<`, `>`, `` ` ``, `$` and non-ASCII escaped | `replayer/test/replay.test.ts` |
| SQL injection | Bound parameters. Project SQL runs in `psql \restrict` as a role with no rights elsewhere | `collector/test`, `sandbox.container.test.ts` |
| Oversized or endless telemetry | Body, span, attribute and text limits, a token bucket, a cap on stored spans | `collector/test` |
| Secrets in telemetry | Attributes are kept by allowlist. Bodies and queries are dropped except listed fields. Emails, tokens, cookies, cards and credentials in text are replaced. Sessions are hashed with a random salt | `collector/test` |
| Project code in replay attacks the host | Non-root, read-only disk, no capabilities, no new privileges, no mounts, no Docker socket, an internal network with no internet, and memory, CPU, process, file and time limits | `sandbox.container.test.ts` |
| Install scripts | `npm ci --ignore-scripts` from a lockfile that may only point at the npm registry with integrity hashes | `replayer/src/dependencies.ts` |
| Containers left behind | Labels, cleanup in `finally` and on signals, a sweep of stale runs, and a CI step that fails if anything remains. A mutant removes cleanup and the tests notice | `sandbox.container.test.ts`, `scripts/mutants.mjs` |
| Another website calls the local API | Loopback only, host and origin checks | `api/test` |

## Accepted

- Docker itself is trusted. A kernel or runtime escape is out of scope.
- Project code shares a process with the replay harness and could misreport its own outcome.
- Redaction by pattern cannot know every secret. The allowlist is the main defence and patterns are the second.
- A person who can read the SQLite file can read redacted traces.
