# Original harbor detail for Blue Horizon

Blender not found in PATH, Program Files, user programs or D: installation folders; no software installed. This candidate is original code-native Three r170 geometry, not a Blender export/GLB and not existing game artwork.

Import createHarborDetail from './systems/harbor-detail.mjs'. Replace ONLY the old port visual group contents with:
    const harborDetail=createHarborDetail(THREE,{quality:slowMode()?'low':'high',shadows:!slowMode()});
    const port=harborDetail.group;port.position.set(-60,0,-150);scene.add(port);

Existing per-frame positioning of port group unchanged. No collision, economy, route, or gameplay changes. Model local size approximately 70 wide, 38 deep, 16 tall, Y=0 waterline, quay front towards positive Z. Existing surrounding terrain determines land appearance; position model appropriately relative to coast. Asset is standalone with no textures/no resources and has dispose() for future LOD swaps. Existing ship remains unchanged. Low mobile 3632 triangles / 276 instances, high 6168 / 459; all use 4 instanced batches (shadow passes can add work). Medium 5368 / 392. Browser standalone preview with existing ocean and unchanged ship verified on 1440×900,844×390,640×360. Actual root integrated preview not performed. Physical-device GPU performance not measured.
