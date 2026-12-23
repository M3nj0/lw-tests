# Select, save and find streets in the editor

The maintainer requested street selection while aiming at a center dot, additive clicks and a named record an agent could read. The [selection tools](../../src/editor/street-selection.ts) highlighted picked road sections and connected successive picks along a street. The [local save endpoint](../../editor/README.md) published one named JSON record with street names and exact endpoints. The [address search](../../src/editor/address-search.ts) used the source map's street destinations to move the camera after choosing a result.

Chrome verified the search result, street teleport, seven connected sections selected with two clicks across a tile boundary, saving and clearing. All 19 tests passed. The address search used street-level destinations.
