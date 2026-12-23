# Park the rally hatch by the starting crossing

ASTRA built an original [rally hatch](../../src/rally-car.ts) and [parked it](../../src/editor/parked-car.ts) facing out of the first diagonal bay beside the Avenida de España crossing. The model kept steering separate from wheel rotation for future driving. The parked car stayed still and the editor kept its existing controls.

The [focused tests](../../tests/rally-car.test.mjs) verified forward and reverse travel, front steering, orientation and four tyre contacts. Chrome 159 on Windows with SwiftShader showed the parked car from the front, rear, side and above. Driving remained outside this change.
