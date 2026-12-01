# Evaluation tables

Written by `node evaluation/tables.mjs`. Do not edit by hand.

The risk score beats random in 3 of 3 repositories, lines of code in 0 and a plain commit count in 2, counting only differences whose 95% interval is above zero. Where it does not beat a commit count, the commit count is the simpler choice.

## Development: is the true cause ranked first?

19 incidents with a fault, as measured by the independent truth program. Counts with 95% intervals. The baselines see the same deploy.

| Method | Commit 1st | Commit in top 3 | Missed | File 1st | File in top 3 |
| --- | --- | --- | --- | --- | --- |
| Codebase City | 19 of 19 (83% to 100%) | 19 of 19 (83% to 100%) | 0 | 19 of 19 (83% to 100%) | 19 of 19 (83% to 100%) |
| Newest commit | 4 of 19 (9% to 43%) | 15 of 19 (57% to 91%) | 4 | 4 of 19 (9% to 43%) | 15 of 19 (57% to 91%) |
| Most changed file | 3 of 19 (6% to 38%) | 13 of 19 (46% to 85%) | 6 | 3 of 19 (6% to 38%) | 13 of 19 (46% to 85%) |
| Top stack frame | 16 of 19 (62% to 94%) | 16 of 19 (62% to 94%) | 3 | 16 of 19 (62% to 94%) | 17 of 19 (69% to 97%) |
| Error count list | 11 of 19 (36% to 77%) | 11 of 19 (36% to 77%) | 8 | 6 of 19 (15% to 54%) | 11 of 19 (36% to 77%) |

## Development: what was confirmed?

An incident counts once. A false confirmation is a CONFIRMED label on a commit that the truth program does not call the cause, or on an incident with no fault.

| Incidents | Confirmed, right commit | False confirmations | Likely | Unstable | Unknown | No finding |
| --- | --- | --- | --- | --- | --- | --- |
| 19 with a fault | 19 of 19 (83% to 100%) | 0 | 0 | 0 | 0 | 0 |
| 13 without a fault | not possible | 1 | 0 | 0 | 0 | 12 |

## Development: tests and mapping

A generated test counts as good when it was really run, failed on the commit and passed on its parent.

| Measure | Result |
| --- | --- |
| Generated tests that fail on the commit and pass on its parent | 20 of 20 (84% to 100%) |
| Spans that could not be mapped to code | 74,213 of 330,895 (22%) |
| Truth and author agree on whether there is a fault | 30 of 32 (80% to 98%) |

## Development: every incident that did not go as hoped

Faults that were not confirmed, and findings where there was no fault.

| Incident | Truth | Engine |
| --- | --- | --- |
| d12 | no fault | CONFIRMED: timeout\|GET /api/reports/stock\|src/server/services/reports.ts#stockReport |

## Cracks: does the risk score find the files that get fixed later?

The last quarter of each history is the future. AUC is the chance that a file that was fixed later ranks above one that was not: 0.5 is guessing. Coverage was not measured for these repositories, so that part is unknown. Every attempt is listed.

| Repository | Files, fixed later | Risk score | Commit count | Lines of code | Random | Score minus commit count | Score minus lines |
| --- | --- | --- | --- | --- | --- | --- | --- |
| honojs/hono | 239, 97 | 0.88 (0.84 to 0.92) | 0.80 (0.74 to 0.85) | 0.84 (0.79 to 0.89) | 0.48 (0.41 to 0.56) | 0.04 to 0.12 | -0.00 to 0.09 |
| colinhacks/zod | 209, 85 | 0.86 (0.81 to 0.91) | 0.80 (0.73 to 0.85) | 0.82 (0.76 to 0.88) | 0.50 (0.42 to 0.58) | 0.03 to 0.10 | -0.01 to 0.10 |
| butterfly-effect (author's own) | 124, 11 | 0.85 (0.73 to 0.95) | 0.78 (0.60 to 0.94) | 0.78 (0.65 to 0.91) | 0.49 (0.35 to 0.65) | -0.00 to 0.16 | -0.05 to 0.19 |

## Cracks: fixed files among the top tenth

How many of the highest ranked 10% of files were fixed later.

| Repository | Risk score | Commit count | Lines of code | Random |
| --- | --- | --- | --- | --- |
| honojs/hono | 23 of 24 | 18 of 24 | 22 of 24 | 10 of 24 |
| colinhacks/zod | 16 of 21 | 16 of 21 | 14 of 21 | 8 of 21 |
| butterfly-effect (author's own) | 4 of 12 | 3 of 12 | 4 of 12 | 0 of 12 |

## Stable layout over 50 commits

Placements of files that stayed from one commit to the next, and how many of them moved.

| Repository | Placements | Moved here | Moved in a sorted grid |
| --- | --- | --- | --- |
| honojs/hono | 22,944 | 0 | 337 |
| colinhacks/zod | 25,766 | 0 | 549 |
| butterfly-effect (author's own) | 8,196 | 0 | 255 |

## Effort: actions needed to reach each answer

Counted by the author on the hero incident, starting from an open tool. The comparison is a plain error log with a trace list, where a reader greps, opens traces and runs git. An action is a click, a key press, a command, or opening one record to read. Human speed is not measured yet.

| Question | Codebase City | Log and trace list | Model, plan or list: fewest actions |
| --- | --- | --- | --- |
| What is failing, since when, and for whom? | 0 actions, 1 screen | 4 actions: filter errors, sort by time, open a trace, find the page that calls the route | Sentence and picture: 0. Model: 1. List: 1 |
| Which commit, and is that confirmed? | 1 action, 1 more screen | 7 actions and no confirmation: read the stack, blame the line, list the deploy, read 4 commits | Sentence: 0. Evidence page: 1 |
| Which 5 files are riskiest, and why? | 1 action, 1 screen | Not answered by logs | List: 1. Model: 2 |
| Does this change touch risky code? | 1 action, or 0 in a pull request | Not answered by logs | List: 1 |
| Where does this request go? | 1 action, 1 screen | 2 actions: find a trace, open it. Functions and files must be matched by hand | Ordered steps: 1. Model beside them: 1 |

## Smoothness on a real graphics card

ANGLE (NVIDIA, NVIDIA GeForce GTX 1650 (0x00001F99) Direct3D11 vs_5_0 ps_5_0, D3D11). Installed Chrome at 1440 by 900 on a 120 Hz display, gaps between animation frames measured by a separate loop. Buildings come from the engine's model of microsoft/vscode; the moving requests are a load for the test and not recorded traffic.

| Buildings | Action | Median gap | 95th percentile | Worst frame | Frames over 50 ms |
| --- | --- | --- | --- | --- | --- |
| 500 | drag | 8.3 ms | 8.5 ms | 16.8 ms | 0 |
| 500 | fly | 8.3 ms | 8.5 ms | 16.9 ms | 0 |
| 500 | switch view | 8.3 ms | 8.5 ms | 8.7 ms | 0 |
| 500 | play, 1400 moving requests | 8.3 ms | 8.5 ms | 41.6 ms | 0 |
| 2,000 | drag | 8.3 ms | 8.5 ms | 25 ms | 0 |
| 2,000 | fly | 8.3 ms | 8.7 ms | 41.6 ms | 0 |
| 2,000 | switch view | 8.3 ms | 8.5 ms | 16.9 ms | 0 |
| 2,000 | play, 1400 moving requests | 8.3 ms | 8.5 ms | 16.8 ms | 0 |
| 5,000 | drag | 8.3 ms | 8.5 ms | 25 ms | 0 |
| 5,000 | fly | 8.3 ms | 16.7 ms | 58.3 ms | 1 |
| 5,000 | switch view | 8.3 ms | 8.6 ms | 108.2 ms | 6 |
| 5,000 | play, 1400 moving requests | 8.3 ms | 8.6 ms | 100 ms | 5 |
