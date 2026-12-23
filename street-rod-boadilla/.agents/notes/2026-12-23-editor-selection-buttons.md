# Start street selections with a left click

The maintainer requested a way to start a new selection with the left mouse button. A valid left click replaced the active sections and cleared the draft name. The right button extended the path or removed a highlighted section. Clicks that missed the roads left the selection intact. The [creation viewport guide](../../docs/editor.md) records both controls.

Desktop Chrome reproduced the previous behavior by retaining 15 sections after two left clicks. The updated viewport kept only the second road section, preserved it when aimed away from roads and extended it through the Mártires roundabout with the right button. A second right click removed the final section. The 31 tests and production build passed.

The maintainer questioned moving selection extension to the right button. The editor restored left-click selection, extension and removal. The **Clear** control resets the active selection.
