# Break parapets and hedges

A hard blow knocks a piece off a parapet, one square wreck in nine vaults it, and hedges give way in a burst of leaves. Fable designed it and Opus implemented it.

The map drew the bridge parapet as one long box, so nothing could come out of it. It now consists of lengths of a metre that follow the same straight line and look the same. A broken piece is taken out of the shared mesh by folding its corners together, which keeps the map in the same draw calls.

Most hedges stand in front of a façade, and there the house stops the car a moment later. The lab looks for one with room behind it.

[Low walls and hedges](../../docs/architecture/collisions.md#low-walls-and-hedges) has the numbers. To see it, press F2, open **Crashes** and use the buttons **Parapet: chunk**, **Parapet: vault**, **Through a hedge** and **Along a hedge**. The maintainer's review remained pending.
