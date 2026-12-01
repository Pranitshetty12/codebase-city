# What the analysis does not know

**Scope.** TypeScript with Fastify, Prisma, Postgres, React and Vitest, with OpenTelemetry traces. Anything else
is drawn as fog and labeled UNKNOWN.

**Syntax only.** The city is read from syntax trees without type information.
- A route is certain when its receiver is typed as Fastify or created by `Fastify()`, otherwise likely.
- Calls are followed through imports and local names. Calls through objects, callbacks, dependency injection
  or dynamic property names are not seen.
- A Prisma query is recognised by `client.model.operation`. Raw SQL links to tables by name only, as a guess.
- A page is linked to a route when a string that begins with `/api/` is passed to a call in code it imports.

**Features** are React Router pages. A feature used by another service is not seen.

**Mapping spans.** OBSERVED needs `code.file.path` on the span. INFERRED uses the route or the table. The rest is
unmapped and counted. In the demo about a quarter of spans are unmapped, mostly Prisma internals.

**Fires.** Failure means a server span with status 500 or above. Wrong answers with status 200, client errors,
slowness without a timeout and background jobs are not fires. A route that is always broken has no rise and
raises no fire. Fewer than 20 earlier requests leave the baseline unknown.

**Causes.** Suspects are commits deployed when the failure began. A fault from configuration, data, an external
service or infrastructure has no commit and ends as UNKNOWN. Without `vcs.ref.head.revision` on the telemetry no
commit can be suspected. Two faults with the same exception type in the same function are one group.

**Timeouts** are blamed on the function that used the most time of its own. If a deadline was shortened, the
function that used the time may not be the one that changed.

**Replay** uses the project's seed, not production data. Requests that depend on data that is not in the seed will
not fail again and stay LIKELY. Body fields that were not listed are replaced by neutral values, and the page
says which. Time, randomness and outside services are not controlled: if they matter the controls disagree and
the label is UNSTABLE. Project code runs in the same process as the replay harness, so a hostile project could
lie about its own result. It cannot reach anything else.

**Risk** ranks files inside one repository. It sees commit messages, so projects that do not write "fix" look
calmer. Coverage that was not measured widens the score and is never counted as covered. A file that matters but
has not changed scores low.

**Not measured:** other languages and frameworks, traces from several services together, weeks of traffic,
repositories above 20,000 files, and how fast people are with it.
