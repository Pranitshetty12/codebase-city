# Polish

Every key screen was screenshotted at 390, 768, 1440 and 1920, in both themes, with `packages/web/e2e/shots.mjs`.
The question at each screen: what is the finding, and can it be seen in five seconds?

## Loop 1: the ten weakest details

| # | Weak detail | Fix |
| --- | --- | --- |
| 1 | The model was small in its frame, with dead space around it | The camera finds the smallest distance that fits every corner, and looks from the side that shows it larger |
| 2 | The route line drew every hop and tangled | It draws the chain from the visitor's page to the failure. Tables are left out of the line |
| 3 | The timeline counted all requests, so failures were thin red slivers | With a finding it counts only the affected routes |
| 4 | Two files called `checkout.ts` had the same label | Files that share a name show their folder |
| 5 | Steps lost their labels when they overlapped | Step labels try eight places before they give up |
| 6 | The day model was white on white | Plates are darker than buildings, and the light is lower |
| 7 | The plan was rotated, and fire seen from above was a blob | The plan is axis aligned and the flame lies on its side |
| 8 | The code panel showed the fixed version with a marked line | It shows the version that failed |
| 9 | The waterfall listed each query twice with library names | Nested queries are folded and counted below |
| 10 | On a phone the list was wider than the screen, and the header took three rows | Grid children may shrink; the search shortcut hides |
