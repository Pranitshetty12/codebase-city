# Two minute demo

Start with `node start.mjs` and open http://localhost:4500.

1. **0:00** The page opens on one sentence: checkout is failing, and a commit is the confirmed cause.
2. **0:10** Click *Before*. "Checkout is answering: 49 requests, none failed." Windows are lit, nothing burns.
3. **0:20** Drag the timeline over the first dashed line. A commit goes out and `addresses.ts` ignites. The red
   part of the bars is checkout requests that failed. The line shows the chain from the Checkout page to it.
4. **0:40** *Open this finding.* Left to right: what changed, what breaks, who is affected, 0% to 81%.
5. **0:55** *See the evidence.* Four commits went out together. One has points, with a reason and a line.
6. **1:10** The replay: 500 five times on the commit, 201 five times on its parent, both versions agree with
   themselves. Nothing was believed before the controls.
7. **1:25** *Copy the test.* It was run in the sandbox: failed on the commit, passed on its parent.
8. **1:35** Back to the start, click *Fixed*. The fix went out and the fire is out: 27 requests, none failed.
9. **1:50** Choose "Four times the traffic and no fault". No fire, and the page says that is not proof.
