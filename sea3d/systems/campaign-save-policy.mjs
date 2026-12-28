/** Server-authority display never uses a single-player checkpoint. */
export function canUseSoloCheckpoint({globalWorld,serverVisualActive}){
 if(typeof globalWorld!=='boolean'||typeof serverVisualActive!=='boolean')return false;
 return !serverVisualActive;
}
