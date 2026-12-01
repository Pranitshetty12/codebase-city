# Design

**Subject.** An architect's scale model on a table at dusk. The model is the codebase. The reader is an
engineer who was just told "something is wrong" and has ten seconds.

## Principles

1. **The finding is the headline.** Every screen opens with one plain sentence and one action. A picture
   supports the sentence. If the picture adds nothing, it goes.
2. **Show only what matters first.** The city opens with the burning building, what it calls and who calls
   it. Everything else is a flat footprint until "Everything" is on.
3. **Each mark answers a named question.** Height: how big is this file? Lit windows: how many requests ran
   here? Cracks: how risky is it? Fire: is it failing now? Fog: what do we not know?
4. **Silence is not good news.** No traffic is drawn as unlit and labeled NO SIGNAL. Unread code is fog.
5. **Nothing moves without a reason.** Motion shows a change of state, a request in flight or a camera move.
   When nothing changes, nothing is drawn.

## Color

`packages/web/src/tokens.json` is the only source. `pnpm --filter @codecity/web check-colors` computes text
contrast and the distance between every pair of marks in OKLab, for normal vision and for protan, deutan and
tritan vision, in both themes. It runs in CI.

| Token | Dusk | Day | Used for |
| --- | --- | --- | --- |
| ground | #1b2530 | #e4e9ec | the table |
| card | #948f86 | #fbfbf9 | buildings |
| window | #ffd98a | #a87400 | requests, nothing else |
| fire | #ff4a1c | #b81d00 | failing requests, nothing else |
| plan | #82bdf4 | #155a9c | selection and links, like a pencil line |
| fog | #4d5d6e | #8d9ba7 | what is unknown, always with hatching |

Text is always ink. A status is a shape plus a word beside ink text, never colored text.

Why not the usual looks: no cream page with a serif and terracotta, no black with one neon, no cards of equal
size. The table is blue-grey because dusk is; warmth comes only from lit windows, so warmth means activity.

## Type

Barlow, drawn from road signs and number plates, for everything read; its semi-condensed cut for dense
tables and map labels. Red Hat Mono for code and hashes only. Scale: 13, 15, 17, 21, 28, 40. Sentence case.
Left aligned. Lines stay under 72 characters.

## Layout

```
wordmark   incident v          Findings  City  Risk  Merge check  Requests  Evaluation     search  theme
--------------------------------------------------------------------------------------------------------
Checkout failed from 06:09 until 06:10, and commit 0b90461 is the confirmed cause.
[CONFIRMED] why that label is fair                                             next: one action

what changed  ------------------->  what breaks  ------------------->  who is affected
commit, file, the changed lines     function, error, 0% to 81%        feature, page, visitors

time  |  bars: requests, with failures in the fire color, deploys marked  |

the city, showing only those buildings                                      [Only what matters | Everything]
```

## Where 2D wins

The plan is the same scene seen from above with the roofs labeled; buildings sink into it, so the change of
view is a morph. The list is a table with every value the city draws. Which one answers each question with
fewest steps is measured in `docs/EVALUATION.md`, and the faster one opens by default for that question:

- "What is riskiest?" opens as a list. A ranking is a list.
- "What is failing?" opens as a sentence and a left-to-right picture.
- "Where does this request go?" opens as ordered steps with the city beside them.
- "How is it all laid out?" is the one question the city opens for.

## Motion

Camera flights and morphs take 450 ms with an ease-out. A fire rises once, over 900 ms, then holds still.
With reduced motion every change is immediate and moving requests become static route lines.
