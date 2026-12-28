/** Prepare visual replacement before the caller commits any restored game state. */
export async function prepareGlobalRestoreModel({shipId,mobile,load,isCurrent,dispose}){
 if(!['caravel','panokseon','turtle_ship'].includes(shipId)||typeof mobile!=='boolean'||typeof load!=='function'||typeof isCurrent!=='function'||typeof dispose!=='function')throw Error('checkpoint_model_invalid');
 let model=null;if(shipId!=='caravel')model=await load(shipId,{mobile});
 if(!isCurrent()){if(model)dispose(model);throw Error('cloud_not_connected');}return model;
}
