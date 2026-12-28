// Blue Horizon ocean, original procedural shader + concentric mesh. No assets/network/audio.
// Designed specifically for Three.js r170. All distances are scene/world units.
const TAU=Math.PI*2;
export const OCEAN_QUALITY=Object.freeze({
 low:Object.freeze({rings:60,segments:72,detail:1,pixelRatio:1.0}),
 medium:Object.freeze({rings:92,segments:120,detail:2,pixelRatio:1.25}),
 high:Object.freeze({rings:128,segments:160,detail:3,pixelRatio:1.5})
});
const waveList=Object.freeze([
 Object.freeze({direction:[.89,.456],amplitude:.52,wavelength:25,speed:1.12,phase:0}),
 Object.freeze({direction:[-.40,.9165],amplitude:.25,wavelength:12,speed:1.54,phase:1.7}),
 Object.freeze({direction:[.24,-.9708],amplitude:.11,wavelength:6.5,speed:2.06,phase:3.1}),
 Object.freeze({direction:[-.91,-.4146],amplitude:.065,wavelength:3.9,speed:2.45,phase:.9})
].map(w=>Object.freeze({...w,direction:Object.freeze(w.direction.map(n=>n/Math.hypot(...w.direction)))})));
export const OCEAN_WAVES=waveList;
const validNum=(n,label)=>{if(typeof n!=='number'||!Number.isFinite(n))throw new TypeError(label+' must be finite');return n};
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const inputQuality=q=>{if(!Object.hasOwn(OCEAN_QUALITY,q))throw new RangeError('unknown ocean quality: '+q);return OCEAN_QUALITY[q]};
const vec2=(value,name)=>{if(!value||value.length!==2)throw new TypeError(name+' must be [x,z]');return [validNum(value[0],name),validNum(value[1],name)]};

/** Pure CPU sample: exactly the same four long-wave phases as GPU; optional ship heave input. */
export function sampleOcean(x,z,time=0,seaState=1,seaLevel=0){
 [x,z,time,seaState,seaLevel].forEach((v,i)=>validNum(v,['x','z','time','seaState','seaLevel'][i]));
 seaState=clamp(seaState,0,2);
 let height=seaLevel,dx=0,dz=0;
 for(const w of waveList){
  const k=TAU/w.wavelength,p=k*(x*w.direction[0]+z*w.direction[1])-w.speed*time+w.phase;
  const a=w.amplitude*seaState; height+=a*Math.sin(p);
  const slope=a*k*Math.cos(p);dx+=w.direction[0]*slope;dz+=w.direction[1]*slope;
 }
 const n=Math.hypot(dx,1,dz);
 return {height,normal:[-dx/n,1/n,-dz/n],slope:[dx,dz]};
}

/** Radial topology: fine near fleet, logarithmic spacing far from camera. Single mesh; no LOD cracks. */
export function buildOceanGeometry(THREE,{quality='medium',radius=1250,nearRadius=36}={}){
 const {rings,segments}=inputQuality(quality);validNum(radius,'radius');validNum(nearRadius,'nearRadius');
 if(radius<=nearRadius||nearRadius<=0)throw new RangeError('expected radius > nearRadius > 0');
 const vertices=1+rings*segments,positions=new Float32Array(vertices*3),indices=new Uint16Array(segments*3+(rings-1)*segments*6);
 // 42% of rings cover the nearest 36 units, rest grow smoothly to horizon.
 const first=Math.max(8,Math.round(rings*.42));let v=1;
 for(let ring=1;ring<=rings;ring++){
  const r=ring<=first?nearRadius*ring/first:nearRadius*Math.pow(radius/nearRadius,(ring-first)/(rings-first));
  for(let segment=0;segment<segments;segment++){
   const a=TAU*segment/segments;positions[v*3]=r*Math.cos(a);positions[v*3+2]=r*Math.sin(a);v++;
  }
 }
 let p=0;
 for(let i=0;i<segments;i++){indices[p++]=0;indices[p++]=1+(i+1)%segments;indices[p++]=1+i}
 for(let ring=1;ring<rings;ring++)for(let i=0;i<segments;i++){
  const a=1+(ring-1)*segments+i,b=1+(ring-1)*segments+(i+1)%segments,c=1+ring*segments+i,d=1+ring*segments+(i+1)%segments;
  indices[p++]=a;indices[p++]=b;indices[p++]=c;indices[p++]=b;indices[p++]=d;indices[p++]=c;
 }
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(positions,3));g.setIndex(new THREE.BufferAttribute(indices,1));
 // Bounds include vertical wave displacement.
 g.boundingSphere=new THREE.Sphere(new THREE.Vector3(),Math.hypot(radius,3));return g;
}
const vertexShader=`
uniform float uTime;
uniform float uSeaState;
uniform vec4 uWave[4];
uniform vec2 uWaveExtra[4];
varying vec3 vWorld;
varying vec2 vSlope;
varying float vCrest;
void main(){
 vec4 p=modelMatrix*vec4(position,1.0);
 float h=0.0,crest=0.0;vec2 slope=vec2(0.0);
 for(int i=0;i<4;i++){
  vec4 w=uWave[i];vec2 extra=uWaveExtra[i];float phase=dot(p.xz,w.xy)*w.w-extra.x*uTime+extra.y;
  float s=sin(phase),a=w.z*uSeaState;
  h+=a*s;slope+=w.xy*(a*w.w*cos(phase));crest+=max(0.0,s-0.48)*w.z;
 }
 p.y+=h;vWorld=p.xyz;vSlope=slope;vCrest=crest;
 gl_Position=projectionMatrix*viewMatrix*p;
}
`;
const fragmentShader=`
uniform float uTime,uSeaState,uFogDensity,uNearDepth,uShallowRange,uCoastEnabled,uSunIntensity;
uniform vec2 uCoastCenter,uCoastRadii;
uniform vec3 uDeep,uShallow,uHorizon,uZenith,uSunColor,uSunDirection,uFogColor;
uniform vec4 uWakes[3]; // position.xz, forward.xz
uniform float uWakeStrength[3];
varying vec3 vWorld;
varying vec2 vSlope;
varying float vCrest;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){
 vec2 i=floor(p),f=fract(p);vec2 u=f*f*(3.0-2.0*f);
 return mix(mix(hash(i),hash(i+vec2(1.0,0.0)),u.x),mix(hash(i+vec2(0.0,1.0)),hash(i+vec2(1.0)),u.x),u.y);
}
vec2 noiseSlope(vec2 p){
 vec2 i=floor(p),f=fract(p),u=f*f*(3.0-2.0*f),du=6.0*f*(1.0-f);
 float a=hash(i),b=hash(i+vec2(1.0,0.0)),c=hash(i+vec2(0.0,1.0)),d=hash(i+vec2(1.0));
 return vec2(mix(b-a,d-c,u.y)*du.x,mix(c-a,d-b,u.x)*du.y);
}
vec2 ripple(vec2 p,vec2 d,float wavelength,float a,float speed){
 float k=6.2831853/wavelength;
 float phase=k*dot(p,d)-speed*uTime;
 return d*(a*k*cos(phase));
}
void main(){
 vec2 p=vWorld.xz;
 vec3 V=normalize(cameraPosition-vWorld),S=normalize(uSunDirection);
 float dist=length(cameraPosition.xz-p),detailFade=1.0-smoothstep(42.0,230.0,dist);
 // Long-wave normals from vertex derivatives plus small directional capillary normal waves.
 vec2 warp=vec2(noise(p*.091+vec2(.021,-.016)*uTime),noise(p*.127+19.0+vec2(-.018,.025)*uTime))-.5;
 vec2 q=p+warp*2.8;
 float modulation=.48+.52*noise(p*.215+warp);
 vec2 r=.063*noiseSlope(q*.93+vec2(.48,-.25)*uTime)+ripple(q,vec2(.8,.6),1.42,.010,3.7);
 #if OCEAN_DETAIL >= 2
  r+=.038*noiseSlope(q*1.94+vec2(-.65,.81)*uTime)+ripple(q+warp*.9,vec2(-.6,.8),.91,.005,4.9);
 #endif
 #if OCEAN_DETAIL >= 3
  r+=.023*noiseSlope(q*3.25+vec2(.92,-1.10)*uTime)+ripple(q+warp*1.3,vec2(.34,-.94),.53,.003,6.8);
 #endif
 vec3 N=normalize(vec3(-(vSlope.x+r.x*modulation*detailFade*uSeaState),1.0,-(vSlope.y+r.y*modulation*detailFade*uSeaState)));
 float facing=clamp(dot(V,N),0.0,1.0),fresnel=.022+.978*pow(1.0-facing,5.0);
 vec3 R=reflect(-V,N);
 float skyY=clamp(R.y,0.0,1.0);
 vec3 reflected=mix(uHorizon,uZenith,pow(skyY,.52));
 float spec=pow(max(dot(reflect(-S,N),V),0.0),74.0)*(.66+.34*noise(p*.47+warp));
 float wideSpec=pow(max(dot(reflect(-S,N),V),0.0),13.0);
 float noon=max(0.0,S.y);
 reflected+=uSunColor*(spec*.80+wideSpec*.065)*uSunIntensity;
 // Elliptical coastal shelf, optional and explicitly supplied by the map. No texture dependency.
 float shelf=0.0,shore=0.0;
 if(uCoastEnabled>.5){
  vec2 relative=(p-uCoastCenter)/max(uCoastRadii,vec2(1.0));
  float edge=(length(relative)-1.0)*min(uCoastRadii.x,uCoastRadii.y);
  shelf=(1.0-smoothstep(0.0,uShallowRange,max(edge,0.0)))*uNearDepth;
  shore=(1.0-smoothstep(0.0,7.5,abs(edge)))*uNearDepth;
 }
 float mottled=noise(p*.12+vec2(.014,-.021)*uTime);
 vec3 body=mix(uDeep,uShallow,shelf*(.82+.18*mottled));
 body*=.84+.20*noon+.16*clamp(dot(S,N),0.0,1.0)+.08*mottled;
 vec3 color=mix(body,reflected,clamp(fresnel*.88+.08,0.0,1.0));
 color+=uSunColor*spec*.24*uSunIntensity;
 // Broad breaking crests, filtered by distance; fine white foam stippled in world coordinates.
 float crest=smoothstep(.29,.48,vCrest*uSeaState);
 float foamNoise=noise(p*.71+vec2(.11,-.19)*uTime+warp*1.7)*.7+noise(p*1.9+warp*1.4)*.3;
 float foam=crest*smoothstep(.42,.81,foamNoise)*(.34+.66*detailFade);
 float shoreRipples=.5+.5*sin((length((p-uCoastCenter)/max(uCoastRadii,vec2(1.0)))*min(uCoastRadii.x,uCoastRadii.y))*.88-uTime*2.7);
 foam=max(foam,shore*smoothstep(.32,.83,shoreRipples)*(.35+.65*foamNoise)*.72);
 // Optional wakes: directional wedge + central churn; visual only, never modifies ship simulation.
 for(int i=0;i<3;i++){
  if(uWakeStrength[i]>.001){
   vec4 wk=uWakes[i];vec2 delta=p-wk.xy,dir=normalize(wk.zw);
   float rear=-dot(delta,dir),side=abs(dot(delta,vec2(-dir.y,dir.x)));
   float valid=smoothstep(1.0,5.5,rear)*(1.0-smoothstep(22.0,70.0,rear));
   float arms=1.0-smoothstep(.20,1.30,abs(side-rear*.31));
   float churn=(1.0-smoothstep(.7,2.6+rear*.025,side))*(1.0-smoothstep(8.0,24.0,rear));
   foam=max(foam,valid*(arms*.68+churn*.48)*(.30+.70*foamNoise)*uWakeStrength[i]);
  }
 }
 vec3 foamCol=mix(vec3(.64,.84,.82),vec3(.92,.96,.94),foamNoise);
 color=mix(color,foamCol,clamp(foam,0.0,.84));
 // Match the world's horizon haze; smooth radial fade prevents an obvious ocean edge.
 float fog=1.0-exp(-uFogDensity*uFogDensity*dist*dist);
 color=mix(color,uFogColor,clamp(fog,0.0,1.0));
 gl_FragColor=vec4(color,1.0);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}
`;

/** Create an independently owned ocean. Public integration only needs mesh/update/dispose.
 * @param THREE import namespace (existing r170 dependency). No renderer or network access.
 * @param options {quality,radius,nearRadius,seaLevel,seaState,sunDirection,deepColor,shallowColor,
 *  horizonColor,zenithColor,fogColor,fogDensity,sunColor,sunIntensity,coast}
 */
export function createOcean(THREE,options={}){
 if(!THREE?.BufferGeometry||!THREE?.ShaderMaterial||!THREE?.Mesh)throw new TypeError('Three.js namespace required');
 let quality=options.quality??'medium';inputQuality(quality);
 const radius=options.radius??1250,nearRadius=options.nearRadius??36;
 const seaLevel=validNum(options.seaLevel??0,'seaLevel');
 const uniforms={
  uTime:{value:0},uSeaState:{value:clamp(validNum(options.seaState??1,'seaState'),0,2)},
  uWave:{value:waveList.map(w=>new THREE.Vector4(...w.direction,w.amplitude,TAU/w.wavelength))},
  uWaveExtra:{value:waveList.map(w=>new THREE.Vector2(w.speed,w.phase))},
  uDeep:{value:new THREE.Color(options.deepColor??'#083d59')},uShallow:{value:new THREE.Color(options.shallowColor??'#258b87')},
  uHorizon:{value:new THREE.Color(options.horizonColor??'#acced4')},uZenith:{value:new THREE.Color(options.zenithColor??'#4f86ae')},
  uSunColor:{value:new THREE.Color(options.sunColor??'#fff1c9')},uSunDirection:{value:new THREE.Vector3()},
  uFogDensity:{value:clamp(validNum(options.fogDensity??.0035,'fogDensity'),0,.05)},uFogColor:{value:new THREE.Color(options.fogColor??options.horizonColor??'#acced4')},
  uSunIntensity:{value:clamp(validNum(options.sunIntensity??1,'sunIntensity'),0,4)},
  uCoastCenter:{value:new THREE.Vector2()},uCoastRadii:{value:new THREE.Vector2(1,1)},uNearDepth:{value:1},uShallowRange:{value:40},uCoastEnabled:{value:0},
  uWakes:{value:Array.from({length:3},()=>new THREE.Vector4(0,0,0,-1))},uWakeStrength:{value:[0,0,0]}
 };
 const material=new THREE.ShaderMaterial({name:'BlueHorizonOcean',uniforms,defines:{OCEAN_DETAIL:inputQuality(quality).detail},vertexShader,fragmentShader,side:THREE.FrontSide,depthWrite:true,depthTest:true});
 const mesh=new THREE.Mesh(buildOceanGeometry(THREE,{quality,radius,nearRadius}),material);mesh.name='Blue Horizon ocean';mesh.position.y=seaLevel;mesh.frustumCulled=false;
 let time=0,disposed=false;
 function active(){if(disposed)throw new Error('ocean disposed')}
 function setSun(direction,intensity=uniforms.uSunIntensity.value){
  active();const v=Array.isArray(direction)?direction:[direction?.x,direction?.y,direction?.z];
  v.forEach(x=>validNum(x,'sunDirection'));if(Math.hypot(...v)<1e-8)throw new RangeError('sun direction must be nonzero');
  uniforms.uSunDirection.value.set(...v).normalize();uniforms.uSunIntensity.value=clamp(validNum(intensity,'sunIntensity'),0,4);
 }
 function setCoast(coast){
  active();if(!coast){uniforms.uCoastEnabled.value=0;return}
  const center=vec2(coast.center,'coast.center'),radii=vec2(coast.radii,'coast.radii');
  if(radii.some(n=>n<=0))throw new RangeError('coast radius must be positive');
  uniforms.uCoastCenter.value.set(...center);uniforms.uCoastRadii.value.set(...radii);
  uniforms.uShallowRange.value=clamp(validNum(coast.shallowRange??40,'shallowRange'),1,250);
  uniforms.uNearDepth.value=clamp(validNum(coast.strength??1,'coast.strength'),0,1);
  uniforms.uCoastEnabled.value=1;
 }
 function setWakes(wakes=[]){
  active();if(!Array.isArray(wakes)||wakes.length>3)throw new RangeError('wakes limit is 3');
  const safe=wakes.map(w=>{const p=vec2(w.position,'wake.position'),f=vec2(w.forward,'wake.forward');if(Math.hypot(...f)<1e-8)throw new RangeError('wake direction must be nonzero');return [p,f,clamp(validNum(w.strength??1,'wake.strength'),0,1)]});
  for(let i=0;i<3;i++){
   if(!safe[i]){uniforms.uWakeStrength.value[i]=0;continue}
   const [p,f,strength]=safe[i],len=Math.hypot(...f);
   uniforms.uWakes.value[i].set(...p,f[0]/len,f[1]/len);uniforms.uWakeStrength.value[i]=strength;
  }
 }
 function update(seconds,{center,seaState}={}){
  active();time=validNum(seconds,'seconds');uniforms.uTime.value=time;
  if(center){const [x,z]=vec2(center,'center');mesh.position.x=x;mesh.position.z=z}
  if(seaState!==undefined)uniforms.uSeaState.value=clamp(validNum(seaState,'seaState'),0,2);
 }
 function setQuality(next){
  active();const cfg=inputQuality(next);if(next===quality)return;const old=mesh.geometry;
  mesh.geometry=buildOceanGeometry(THREE,{quality:next,radius,nearRadius});old.dispose();
  material.defines.OCEAN_DETAIL=cfg.detail;material.needsUpdate=true;quality=next;
 }
 function setFog(color,density=uniforms.uFogDensity.value){active();uniforms.uFogColor.value.set(color);uniforms.uFogDensity.value=clamp(validNum(density,'fogDensity'),0,.05)}
 function sample(x,z,seconds=time){active();return sampleOcean(x,z,seconds,uniforms.uSeaState.value,seaLevel)}
 function dispose(){if(disposed)return;disposed=true;mesh.removeFromParent();mesh.geometry.dispose();material.dispose()}
 setSun(options.sunDirection??[-.52,.67,-.52]);setCoast(options.coast);
 return {mesh,update,setQuality,setSun,setCoast,setWakes,setFog,sample,dispose,get quality(){return quality},get performanceBudget(){return {...inputQuality(quality),vertices:1+inputQuality(quality).rings*inputQuality(quality).segments,triangles:inputQuality(quality).segments*(2*inputQuality(quality).rings-1)}}};
}


