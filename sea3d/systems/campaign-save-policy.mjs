/** Global and server-authority display never use the classic/extended single-player checkpoint. */
export function canUseSoloCheckpoint({globalWorld,serverVisualActive}){
 if(typeof globalWorld!=='boolean'||typeof serverVisualActive!=='boolean')return false;
 return !globalWorld&&!serverVisualActive;
}
