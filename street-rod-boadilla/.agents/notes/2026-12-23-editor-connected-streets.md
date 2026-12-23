# Connect distant street selections

The maintainer wanted two separated road picks to select the intervening sections. The [road index](../../src/editor/roads.ts) previously limited each search to a single street name or an unnamed highway class. It now prefers a continuous route on the same street and falls back to the shortest connected route by length across the nearby road graph. Edges connect through shared endpoints. The [selection tools](../../src/editor/street-selection.ts) extend from the most recent section that remains selected.

The [street selection tests](../../tests/editor-streets.test.mjs) reproduced a skipped route across a street name change, exercised competing routes of different lengths and verified that an unconnected crossing stays separate.

`npm.cmd test` passed 31 tests and `npm.cmd run build` produced the bundle. Desktop Chrome connected 15 sections after two reticle clicks from Avenida de España to Avenida de Adolfo Suárez. Deselecting the final section and clicking beyond the roundabout then continued the selection to 24 sections through Calle de los Mártires. The browser check intercepted save requests to inspect the submitted sections.
