# Blue Horizon solo cloud checkpoint v1 (integration candidate)

Scope: integrated classic solo main, version F7C93293BF48D0BEDECF0EF17A503F893DEFCCF3CB600FD9DE9EF15E1BE0B2ED. Expanded-world saves are explicitly disabled until that profile has its own checkpoint schema. Actual PC/touch browser game UI was verified with an opaque iframe and a simulated trusted parent; separate actual local Worker/D1 bridge payload tests passed. No production activation or full-game hosted runtime proof. Only single-player game state; not competitive ranking proof or multiplayer server authority. Do not expose to an unreviewed external source or add direct HTTP, credentials, localStorage/sessionStorage, external-domain fallback. Save exists only when official published bridge connected. Use exact local official script `fablemeld/bridge-v1.js` SHA EEE19226D22FECDA6CF33470A679F18EF6EB6D1179BF35C37647D5E4FBC3E740 with its license. Parent wrapper establishes authenticated user/release grant; iframe cannot read account tokens.

## Snapshot boundary and main integration

`solo-checkpoint.mjs` exports validateSoloCheckpoint, createSoloCheckpoint, encodeSoloCheckpoint, decodeSoloCheckpoint, assessCheckpointBoundary. `solo-cloud-save.mjs` exports createSoloCloudSave. All user-visible controls must show actual adapter status; don't claim success on click or `postMessage` only.

Only running/finished solo matches at a stable stopped sea or verified dock. No mid-battle, pending quick result, pending loot, territory contest, research panel, port modal, location menu, moving ship. Close UI modal and wait for committed result; a research job in progress is fine (its record is persisted). `runtime` flags are booleans for battleView,battleChoosing,quickEnded,pendingLoot,npcLootView,territoryView,territoryActive,researchPanel,portModalOpen,locationMenuVisible,sailing. All false required. On save press, pause ordinary loop immediately using dedicated `saveBusy` flag without stopping clock at an arbitrary injected value. If sailing, explicitly stop through ordinary dispatch, syncPortVoyage, exact position match, set `lastWater` from confirmed economy position. Call settleWeatherBoundary() until cursor === clockMs(), keep full fractional gameClock (not floor), publishFleetSnapshot() and advanceVictory(match,clockMs()). If phase is already finished and last published fleet does not match actual hull, fail checkpoint rather than fabricate result. Keep all receipts; no partially applied battle. `nav.region` is base sea region (nearSafeHarbor:false), derived as current main, not dynamic harbor effective context. `nav.target` current expected fixed discovery/port anchor; derive targetName from checked catalog on restore. Current game profile is exact immutable profile as in main with discoveryMode explicit. `expectedMatchId` is game-specific constant blue-horizon-3d-test, not account identity.

```js
const context={actorId:actor,expectedMatchId:'blue-horizon-3d-test',expectedProfile:profile,landIndex};
const snapshot=createSoloCheckpoint({actorId:actor,gameClock,match,portEconomy,weather,battlePartsById,npcLoot,researchState,
 nav:{state,strategy,region,target,lastWater,discovered,locationRevision,travelLog,battleIdSeq,battleReceipts,territorySeq,territoryReceipts}},context,runtime);
```

On load validate all before mutation, pause current game and use explicit Continue/Restore UI. Then atomically assign `match`, `portEconomy`, `weather`, `battlePartsById`, `npcLoot`, `researchState`, `gameClock`; current const state uses `Object.assign(state,s.nav.state)`; restore every nav field above, reset `sailing=false,steer=0`, lastWeatherAt=weather.cursorMs, lastWater from checkpoint, clear ephemeral battle/loot/territory/research/modal handles, set `last=performance.now()` before unpause to avoid loading-time elapsed, recompute wx with `weatherContext(weather.cursorMs)`, update targetName, scene/route/HUD. Do not run any battle settlement again. `gameClock` and active motion `state.time` are two distinct clocks. Offline wall clock does NOT advance local solo saves. If validation denies, preserve currently running match and prior remote slot; show reason. Before finished match snapshot, ensure all NPC encounters closed/claimed and all state/clock ledgers valid; open pending encounter cannot be rehydrated safely.

## Official bridge

```js
const bridge=window.createFableMeldBridge(phase=>{/* refresh cloud availability */});
// only after landIndex is initialized and bridge.state()==='connected'
const cloud=createSoloCloudSave({bridge,context,onStatus:updateCloudUI});
const result=await cloud.load(); // result.kind: empty or saved
if(result.kind==='saved') { // show Continue / explicit Discard & New Game
  // after actual restore completes:
  cloud.acceptLoaded({mode:'restored'});
  // OR after explicit user confirmation to replace existing save with new game:
  // cloud.acceptLoaded({mode:'replace_after_user_confirmation'});
}
const result2=await cloud.save(snapshot); // return saved:true only after readback
```

V1 uses exact `send('load',{})` => `{data,updatedAt}`; `send('save',{data})` => `{saved:true,updatedAt}`. Save data max 15,000 UTF8 JSON bytes and 15 server saves/minute. Adapter min 5sec between manual saves, first load required, fresh remote compare before write, readback after. Existing V1 no CAS: simultaneous writers can still race in narrow window, do not claim atomic cross-device prevention. For future separately approved server CAS feature only set casEnabled:true: load returns revision (0 missing), adds `expectedRevision` in save, receives incremented revision, 409 conflict requires explicit reload. No silent retry. Current official bridge can reset channel on denied request; reconnect and load again as appropriate; no silent fallback. A write timeout is uncertain, never report saved until actual reload verifies data. Same user same release only; platform stores per release/user, release upgrades require platform-reviewed migration rather than bypass. Guest and standalone mode only play session; no cloud save or platform local storage fallback.

Raw envelope <=15KB; if larger, native Deflate/base64 compact envelope (bounded 256KiB decoded, 15KB encoded), no third-party libraries or fetched files. If native compression unavailable or exact snapshot exceeds cap, fail closed and preserve remote save. Keep all integrity-significant receipts; current limits are 4096 game encounter IDs, 512 travel journal rows, 256KiB decoded. Compression APIs/security scan still need actual full game source registration and target browser tests; no claim all long games indefinitely fit. Local state validation detects inconsistency, not cryptographic anti-cheat (client can alter its own data). No real money or score certification. Actual Worker fixture is separate proof from main integration.
