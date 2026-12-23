# Creation viewport

The map fills the viewport. The camera starts in flight above the Palacio del Infante Don Luis. Click the map to capture the pointer and enable movement.

| Input | Action |
| --- | --- |
| Mouse | Look around |
| W, A, S, D | Move forward, left, back and right |
| Shift | Accelerate on foot or in flight |
| Space on foot | Jump |
| Double-tap Space | Toggle flight |
| Hold Q while flying | Climb |
| Hold E while flying | Descend |
| Ctrl on foot | Walk slowly |
| Mouse wheel | Move the camera forward along the view or backward along the same line |
| Left click in selection mode | Extend the selection or remove the highlighted section under the center dot |
| Esc | Show or hide editor controls and location |

The controls appear in the upper-left corner and pause movement while the pointer is released. The speed slider ranges from 0 to 10. Level 4 is the default, level 2 matches the original navigation speed, and level 0 stops walking and flight movement. The setting applies for the current page session. Click the map to hide the controls and capture the pointer.

The location readout shows the current 400 m chunk and compass heading. It adds the nearest named street within 85 m, an approximate area and a nearby landmark when the map provides them.

The square minimap opens in the lower-left corner at a fixed 5× zoom. It shows a 2.24 km square around the camera, with north at the top and the arrow pointing along the camera heading.

## Select and save streets

Turn on **Selection mode** in the **Esc** controls, then capture the mouse. Aim the center dot at a street and left-click to select it. Left-click farther along to add the connected sections between the last selection and the new point, including across street name and chunk boundaries. The editor follows the same street when a continuous route exists there. It otherwise follows the shortest connected route it finds. Left-click a disconnected street to add that section on its own or a highlighted section to remove it. Clicking away from the roads keeps the current selection. Selection mode starts off each time the editor loads.

Press **Esc**, enter a name and choose **Save**. The editor saves a [JSON record](../editor/README.md) in the project. **Clear** removes the current highlight and lets you start a new selection. The save operation preserves any existing record with that name.

## Find an address

Press **Esc** and type in the search box in the upper-right corner. Click a result or press **Enter** to move the camera there. The index contains street destinations, so a query with a house number goes to the indexed street location.

## Preview a track

Press **Esc** and use **Track** to choose a saved track or hide the preview. The catalog opens with its active track selected. The arrows show the driving direction half a metre above the road. At a junction, each marked alternative has its own arrows.

Walking uses the terrain elevation as the floor. The creation camera can pass through buildings and trees.

Movement is based on the [Minecraft Creative mouse and keyboard controls](https://www.minecraft.net/en-us/article/minecraft-controls).
