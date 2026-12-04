import * as THREE from 'three';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js';
import {OutputPass} from 'three/addons/postprocessing/OutputPass.js';
import {ShaderPass} from 'three/addons/postprocessing/ShaderPass.js';

let S=7;const R=()=>(S=(S*16807)%2147483647)/2147483647;
const V=(x,y,z)=>new THREE.Vector3(x,y,z);
const FOGC='vec3(.05,.03,.052)';
const NOISE=`float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*vn(p);p*=2.03;a*=.5;}return s;}`;
const FOGF=`vec3 fogit(vec3 c,vec3 w){float d=length(w-cameraPosition);float f=1.-exp(-pow(d*.0034,2.));float hf=exp(-max(w.y,0.)*.045)*(1.-exp(-d*.004))*.55;return mix(c,${FOGC},clamp(f+hf,0.,1.));}`;

/* facade: procedural windows */
function facadeMat(o={}){
  return new THREE.ShaderMaterial({
    uniforms:{uT:{value:0},uLit:{value:o.lit??.42},uCol:{value:o.col??1.5},uFl:{value:o.fl??1.7},uBase:{value:new THREE.Color(o.base??0x0b0d16)},uCyl:{value:new THREE.Vector4(o.cyl?.[0]??0,o.cyl?.[1]??0,o.cyl?.[2]??0,0)},uWarm:{value:o.warm??1},uGain:{value:o.gain??1}},
    vertexShader:`varying vec3 vW;varying vec3 vN;varying float vSeed;
void main(){mat4 m=modelMatrix;
#ifdef USE_INSTANCING
m=modelMatrix*instanceMatrix;
#endif
vec4 w=m*vec4(position,1.);vW=w.xyz;vN=normalize(mat3(m)*normal);vSeed=fract(sin(dot(m[3].xz,vec2(12.9898,78.233)))*43758.5);
gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader:`uniform float uT,uLit,uCol,uFl,uWarm,uGain;uniform vec3 uBase;uniform vec4 uCyl;varying vec3 vW;varying vec3 vN;varying float vSeed;
${NOISE}${FOGF}
void main(){vec3 n=normalize(vN);
vec3 base=uBase*(.55+.45*clamp(n.z*.6+n.x*.25+.5,0.,1.));
base+=vec3(.16,.06,.03)*exp(-vW.y*.06)*.35;
if(abs(n.y)>.6){gl_FragColor=vec4(fogit(uBase*.5,vW),1.);return;}
vec2 uv;
if(uCyl.z>0.){vec2 d=vW.xz-uCyl.xy;uv=vec2(atan(d.y,d.x)*uCyl.z,vW.y);}
else uv=abs(n.x)>.5?vec2(vW.z,vW.y):vec2(vW.x,vW.y);
vec2 c=uv/vec2(uCol,uFl);vec2 id=floor(c),f=fract(c);
vec2 fw=fwidth(c);
vec2 mk=smoothstep(vec2(.2,.24)-fw,vec2(.2,.24)+fw,f)*(1.-smoothstep(vec2(.8,.78)-fw,vec2(.8,.78)+fw,f));
float win=mk.x*mk.y;
float side=n.x*3.1+n.z*7.3;
float h=h21(id+vSeed*91.+side);
float band=step(.5,vn(vec2(id.y*.35,vSeed*40.+side)));
float lit=step(1.-uLit*(.55+.9*band),h);
float fl=h21(id*1.7+floor(uT*.35+h*17.));lit*= (h>.985)? step(.4,fl):1.;
float tw=.75+.25*sin(uT*(1.+h*3.)+h*60.);
vec3 wc=mix(vec3(1.,.62,.32),vec3(1.,.82,.6),h21(id+3.1));
wc=mix(wc,vec3(.55,.9,1.),step(.86,h21(id+7.7))*(1.-uWarm*.5));
float br=(.35+1.1*pow(h21(id+11.),3.))*tw*uGain;
vec3 col=base+wc*win*lit*br;
float lod=clamp(max(fw.x,fw.y)*1.6-.4,0.,1.);
col=mix(col,base+wc*uLit*.32*uGain,lod);
gl_FragColor=vec4(fogit(col,vW),1.);}`
  });
}
function glowMat(hex,k=1,o={}){const m=new THREE.MeshBasicMaterial({color:new THREE.Color(hex).multiplyScalar(k),fog:true,transparent:!!o.op,opacity:o.op??1,blending:o.add?THREE.AdditiveBlending:THREE.NormalBlending,depthWrite:!o.add,side:o.side??THREE.FrontSide});return m}
function strut(a,b,r,mat,grp){const d=new THREE.Vector3().subVectors(b,a),L=d.length();const g=new THREE.CylinderGeometry(r,r,L,5,1,true);const m=new THREE.Mesh(g,mat);m.position.copy(a).addScaledVector(d,.5);m.quaternion.setFromUnitVectors(V(0,1,0),d.normalize());grp.add(m);return m}

export async function buildWorld(canvas,opt){
  const mobile=()=>innerWidth<760;
  const renderer=new THREE.WebGLRenderer({canvas,antialias:false,powerPreference:'high-performance',preserveDrawingBuffer:!!opt.CAP});
  renderer.setPixelRatio(Math.min(devicePixelRatio,mobile()?1.25:1.75));
  renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05;
  const gl=renderer.getContext();const dbg=gl.getExtension('WEBGL_debug_renderer_info');
  const info=dbg?gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER);
  const scene=new THREE.Scene();scene.fog=new THREE.FogExp2(new THREE.Color(.05,.03,.052),.0034);
  const camera=new THREE.PerspectiveCamera(32,1,.5,2000);
  const facades=[];const fm=o=>{const m=facadeMat(o);facades.push(m);return m};
  const anim=[];
  const GOLD=0xffb35a,TEAL=0x2af0cf,PEACH=0xff8a5b;

  /* sky */
  const sky=new THREE.Mesh(new THREE.SphereGeometry(900,32,16),new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,uniforms:{uT:{value:0}},
    vertexShader:`varying vec3 vD;void main(){vD=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`uniform float uT;varying vec3 vD;${NOISE}
void main(){float y=vD.y;vec3 top=vec3(.006,.006,.014),mid=vec3(.05,.022,.05),hor=vec3(.32,.12,.08);
vec3 c=mix(mid,top,smoothstep(.02,.5,y));c=mix(c,hor,exp(-max(y,0.)*14.)*.9);
float cl=fbm(vec2(atan(vD.z,vD.x)*3.,y*9.)+vec2(uT*.01,0.));c+=vec3(.09,.04,.06)*smoothstep(.45,.9,cl)*smoothstep(.45,.05,y)*smoothstep(-.02,.06,y);
vec2 sp=vec2(atan(vD.z,vD.x),asin(clamp(y,-1.,1.)))*160.;vec2 si=floor(sp);float st=h21(si);
float star=step(.9965,st)*smoothstep(.5,.0,length(fract(sp)-.5))*smoothstep(.08,.35,y)*(.6+.4*sin(uT*2.+st*90.));
c+=vec3(.9,.9,1.)*star*.9;gl_FragColor=vec4(c,1.);}`}));
  scene.add(sky);anim.push(t=>sky.material.uniforms.uT.value=t);

  /* live Atlanta skyline footage (graded loop). Source/license: comment in index.html */
  const skyMat=new THREE.ShaderMaterial({
    side:THREE.BackSide,depthWrite:true,
    uniforms:{uMap:{value:null},uOn:{value:0}},
    vertexShader:`varying vec2 vU;varying vec3 vW;void main(){vU=uv;vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader:`uniform sampler2D uMap;uniform float uOn;varying vec2 vU;varying vec3 vW;
void main(){if(uOn<.5){gl_FragColor=vec4(${FOGC},1.);return;}
vec3 c=texture2D(uMap,vU).rgb;
c*=vec3(1.06,.97,1.05);
c=mix(c,vec3(.32,.12,.08),.08);
float edge=smoothstep(0.,.06,vU.x)*smoothstep(1.,.94,vU.x)*smoothstep(0.,.05,vU.y)*smoothstep(1.,.86,vU.y);
c*=.62+.38*edge;
float d=length(vW-cameraPosition);float f=1.-exp(-pow(d*.0024,2.));
gl_FragColor=vec4(mix(c,${FOGC},clamp(f*.7,0.,.72)),1.);}`});
  const ORB={x:4,z:-28},ARC=200*Math.PI/180;
  const skyRig=new THREE.Group();skyRig.position.set(ORB.x,0,ORB.z);scene.add(skyRig);
  const skyBack=new THREE.Mesh(new THREE.CylinderGeometry(156,156,310,32,1,true,Math.PI-ARC/2,ARC),skyMat);
  skyBack.position.y=78;skyRig.add(skyBack);
  const setSkyMap=tex=>{if(!tex)return;tex.colorSpace=THREE.SRGBColorSpace;tex.minFilter=THREE.LinearFilter;tex.magFilter=THREE.LinearFilter;tex.generateMipmaps=false;skyMat.uniforms.uMap.value=tex;skyMat.uniforms.uOn.value=1};
  try{setSkyMap(await new THREE.TextureLoader().loadAsync('assets/skyline-poster.jpg'))}catch(e){}
  if(opt.video){const bind=()=>{const vt=new THREE.VideoTexture(opt.video);vt.colorSpace=THREE.SRGBColorSpace;vt.minFilter=THREE.LinearFilter;vt.magFilter=THREE.LinearFilter;vt.generateMipmaps=false;setSkyMap(vt)};if(opt.video.readyState>=2)bind();else opt.video.addEventListener('loadeddata',bind,{once:true})}


  /* ground + street glow */
  const ground=new THREE.Mesh(new THREE.PlaneGeometry(1400,1400),new THREE.ShaderMaterial({uniforms:{uT:{value:0}},
    vertexShader:`varying vec3 vW;void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader:`varying vec3 vW;${NOISE}${FOGF}
void main(){vec2 g=abs(fract((vW.xz+7.)/14.)-.5)*14.;vec2 fw=fwidth(vW.xz);
float st=1.-smoothstep(1.1-fw.x,1.1+fw.x,g.x);float st2=1.-smoothstep(1.1-fw.y,1.1+fw.y,g.y);
float s=max(st,st2);float d=length(vW.xz-vec2(0.,-30.));
vec3 c=vec3(.012,.012,.02)+vec3(1.,.5,.22)*s*.22*exp(-d*.006);
c+=vec3(.25,.09,.04)*exp(-d*.012)*.25;
gl_FragColor=vec4(fogit(c,vW),1.);}`}));
  ground.rotation.x=-Math.PI/2;scene.add(ground);

  /* landmarks */
  const L={};
  // Bank of America Plaza
  {const g=new THREE.Group();g.position.set(0,0,-42);g.rotation.y=Math.PI/4;
   const sh=new THREE.Mesh(new THREE.BoxGeometry(12,60,12),fm({lit:.4,col:.9,fl:1.05,base:0x0c0e18}));sh.position.y=30;g.add(sh);
   const sb=new THREE.Mesh(new THREE.BoxGeometry(9.6,6,9.6),fm({lit:.5,col:.9,fl:1.05}));sb.position.y=63;g.add(sb);
   const gold=glowMat(GOLD,2.2),goldS=glowMat(GOLD,1.2);
   const y0=66,y1=78,r0=6.6;const corners=[0,1,2,3].map(i=>{const a=i*Math.PI/2+Math.PI/4;return V(Math.cos(a)*r0,y0,Math.sin(a)*r0)});const apex=V(0,y1,0);
   corners.forEach((c,i)=>{strut(c,apex,.16,gold,g);strut(c,corners[(i+1)%4],.14,gold,g)});
   for(let k=1;k<8;k++){const t=k/8,y=lerp(y0,y1,t),rr=r0*(1-t);const cs=[0,1,2,3].map(i=>{const a=i*Math.PI/2+Math.PI/4;return V(Math.cos(a)*rr,y,Math.sin(a)*rr)});cs.forEach((c,i)=>strut(c,cs[(i+1)%4],.07,goldS,g))}
   for(let i=0;i<4;i++){const a=corners[i],b=corners[(i+1)%4];for(let k=1;k<5;k++){const p=a.clone().lerp(b,k/5);strut(p,apex.clone().lerp(p,.0),.045,goldS,g)}}
   const core=new THREE.Mesh(new THREE.ConeGeometry(r0*.92,y1-y0,4,1,true),glowMat(0xff8a3a,.55,{op:.45,add:true,side:THREE.DoubleSide}));core.rotation.y=Math.PI/4;core.position.y=(y0+y1)/2;g.add(core);
   strut(V(0,y1,0),V(0,y1+11,0),.28,gold,g);
   const tip=new THREE.Mesh(new THREE.SphereGeometry(.55,10,8),glowMat(0xff2a1a,4));tip.position.y=y1+11.4;g.add(tip);anim.push(t=>tip.visible=(t%1.6)<.8);
   const wash=new THREE.Mesh(new THREE.CylinderGeometry(8,9,4,4,1,true),glowMat(0xff9a4a,.35,{op:.5,add:true,side:THREE.DoubleSide}));wash.rotation.y=Math.PI/4;wash.position.y=64;g.add(wash);
   scene.add(g);L.boa={g,a:V(0,90,-42),r:12};}
  // Westin Peachtree Plaza
  {const g=new THREE.Group();g.position.set(-28,0,0);
   const c=new THREE.Mesh(new THREE.CylinderGeometry(6,6,52,64),fm({lit:.3,col:.85,fl:1.05,cyl:[-28,0,6],base:0x0e1018}));c.position.y=26;g.add(c);
   const ring=new THREE.Mesh(new THREE.CylinderGeometry(6.25,6.25,2.6,64,1,true),glowMat(TEAL,.95));ring.position.y=48.4;g.add(ring);
   const r2=new THREE.Mesh(new THREE.CylinderGeometry(6.3,6.3,.35,64,1,true),glowMat(0xd8fff8,1.6));r2.position.y=50.4;g.add(r2);
   const cap=new THREE.Mesh(new THREE.CylinderGeometry(5.6,6,1.6,64),glowMat(0x0a0c12,1));cap.position.y=52.6;g.add(cap);
   const av=new THREE.Mesh(new THREE.SphereGeometry(.4,8,6),glowMat(0xff2a1a,4));av.position.y=54;g.add(av);anim.push(t=>av.visible=((t+.5)%1.8)<.9);
   scene.add(g);L.westin={g,a:V(-28,54,0),r:9};}
  // 191 Peachtree
  {const g=new THREE.Group();g.position.set(28,0,-28);
   const b=new THREE.Mesh(new THREE.BoxGeometry(16,48,10),fm({lit:.34,col:.95,fl:1.1,base:0x0d0f19}));b.position.y=24;g.add(b);
   const mid=new THREE.Mesh(new THREE.BoxGeometry(6,50,10.6),fm({lit:.22,col:.8,fl:1.1}));mid.position.y=25;g.add(mid);
   const lit=glowMat(0xfff0d8,1.25),pil=glowMat(0x14161e,1);
   [-5.2,5.2].forEach(x=>{const inner=new THREE.Mesh(new THREE.BoxGeometry(3.4,5.2,7.2),lit);inner.position.set(x,50.6,0);g.add(inner);
     [[-2,-4],[2,-4],[-2,4],[2,4],[0,-4],[0,4]].forEach(([dx,dz])=>{const p=new THREE.Mesh(new THREE.BoxGeometry(.6,5.4,.6),pil);p.position.set(x+dx,50.7,dz);g.add(p)});
     const slab=new THREE.Mesh(new THREE.BoxGeometry(5,.7,9),pil);slab.position.set(x,53.6,0);g.add(slab);
     const pyr=new THREE.Mesh(new THREE.ConeGeometry(2.6,2.4,4),glowMat(0xffe6c0,1.1));pyr.rotation.y=Math.PI/4;pyr.scale.z=1.7;pyr.position.set(x,55.1,0);g.add(pyr)});
   scene.add(g);L.p191={g,a:V(28,57,-28),r:11};}
  // One Atlantic Center
  {const g=new THREE.Group();g.position.set(42,0,-84);
   const b=new THREE.Mesh(new THREE.BoxGeometry(13,54,13),fm({lit:.3,col:.95,fl:1.1,base:0x14121a,warm:1.2}));b.position.y=27;g.add(b);
   const s=new THREE.Mesh(new THREE.BoxGeometry(11,4,11),fm({lit:.5}));s.position.y=56;g.add(s);
   const cop=new THREE.Mesh(new THREE.ConeGeometry(8.6,13,4,1),new THREE.MeshBasicMaterial({color:new THREE.Color(0xd8704a).multiplyScalar(.95),fog:true}));cop.rotation.y=Math.PI/4;cop.position.y=64.5;g.add(cop);
   const edges=new THREE.LineSegments(new THREE.EdgesGeometry(cop.geometry),new THREE.LineBasicMaterial({color:new THREE.Color(0xffc69a).multiplyScalar(2.2),fog:true}));edges.rotation.y=Math.PI/4;edges.position.y=64.5;g.add(edges);
   const cg=glowMat(0xffc69a,2);for(let i=0;i<4;i++){const a=i*Math.PI/2+Math.PI/4;const f=new THREE.Mesh(new THREE.ConeGeometry(.5,3.2,4),cg);f.position.set(Math.cos(a)*6.4,59.6,Math.sin(a)*6.4);g.add(f)}
   strut(V(0,70,0),V(0,77,0),.18,glowMat(0xffc69a,2.4),g);
   scene.add(g);L.oac={g,a:V(42,77,-84),r:11};}
  // SkyView wheel
  {const g=new THREE.Group();g.position.set(-44,15,8);g.rotation.y=.45;g.scale.setScalar(1.15);
   const rimM=new THREE.ShaderMaterial({uniforms:{uT:{value:0}},vertexShader:`varying vec2 vU;void main(){vU=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
     fragmentShader:`uniform float uT;varying vec2 vU;void main(){float a=vU.x*24.-uT*2.2;float s=smoothstep(.2,.5,fract(a))*(1.-smoothstep(.5,.8,fract(a)));
vec3 c=mix(vec3(.16,.94,.81),vec3(1.,.54,.36),step(.5,fract(vU.x*3.-uT*.15)));gl_FragColor=vec4(c*(.5+2.4*s),1.);}`});
   const wheel=new THREE.Group();g.add(wheel);
   [-.9,.9].forEach(z=>{const r=new THREE.Mesh(new THREE.TorusGeometry(10,.16,6,120),rimM);r.position.z=z;wheel.add(r)});
   const sp=glowMat(0xd8e6ff,.9);for(let i=0;i<20;i++){const a=i/20*Math.PI*2;[-.9,.9].forEach(z=>strut(V(0,0,z*.3),V(Math.cos(a)*10,Math.sin(a)*10,z),.035,sp,wheel))}
   const hub=new THREE.Mesh(new THREE.CylinderGeometry(.8,.8,2.4,12),glowMat(0xffffff,2));hub.rotation.x=Math.PI/2;wheel.add(hub);
   const gm=glowMat(0xfff1dc,1.8),gond=[];for(let i=0;i<20;i++){const m=new THREE.Mesh(new THREE.BoxGeometry(.9,1.1,1.4),gm);g.add(m);gond.push(m)}
   const leg=glowMat(0x9aa6c0,.6);[[-1,1],[1,1],[-1,-1],[1,-1]].forEach(([sx,sz])=>strut(V(0,0,sz*.6),V(sx*6.5,-13.5,sz*3),.18,leg,g));
   anim.push(t=>{wheel.rotation.z=t*.05;rimM.uniforms.uT.value=t;gond.forEach((m,i)=>{const a=i/20*Math.PI*2+t*.05;m.position.set(Math.cos(a)*10.6,Math.sin(a)*10.6-.7,0)})});
   scene.add(g);L.wheel={g,a:V(-44,29,8),r:14};}
  // Mercedes-Benz Stadium
  {const g=new THREE.Group();g.position.set(42,0,28);g.rotation.y=.2;
   const N=8,RO=21,RB=17.5,H=10;
   const base=new THREE.Mesh(new THREE.CylinderGeometry(RO,RB,H,N,1,true),new THREE.ShaderMaterial({side:THREE.DoubleSide,uniforms:{uT:{value:0}},
     vertexShader:`varying vec3 vW;varying vec2 vU;void main(){vU=uv;vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
     fragmentShader:`uniform float uT;varying vec3 vW;varying vec2 vU;${NOISE}${FOGF}
void main(){vec2 c=vec2(vU.x*64.,vU.y*5.);vec2 f=fract(c),fw=fwidth(c);float e=1.-smoothstep(.0,fw.x*1.5,min(f.x,1.-f.x))*smoothstep(.0,fw.y*1.5,min(f.y,1.-f.y));
float pane=h21(floor(c));vec3 col=vec3(.03,.035,.05)+vec3(.9,.95,1.)*.07*pane*vU.y;col+=vec3(.16,.94,.81)*e*.5;
col+=vec3(1.,.54,.36)*smoothstep(.9,1.,vU.y)*1.3;gl_FragColor=vec4(fogit(col,vW),1.);}`}));
   base.position.y=H/2;g.add(base);
   const pet=[],edgeM=glowMat(TEAL,2.2),petM=new THREE.MeshBasicMaterial({color:0x0e1220,fog:true,side:THREE.DoubleSide});
   for(let i=0;i<N;i++){const a0=i/N*Math.PI*2,a1=(i+1)/N*Math.PI*2,ai=a1+.42;
     const A=V(Math.cos(a0)*RO,H,Math.sin(a0)*RO),B=V(Math.cos(a1)*RO,H,Math.sin(a1)*RO),C=V(Math.cos(ai)*6.5,H+5.2,Math.sin(ai)*6.5);
     const geo=new THREE.BufferGeometry().setFromPoints([A,B,C]);geo.computeVertexNormals();g.add(new THREE.Mesh(geo,petM));
     strut(B,C,.17,edgeM,g);strut(A,B,.12,glowMat(PEACH,1.8),g);
     for(let k=1;k<4;k++){const p=A.clone().lerp(B,k/4);strut(p,C.clone().lerp(p,.05),.05,glowMat(0x7fd8ff,.8),g)}
     pet.push(C)}
   const halo=new THREE.Mesh(new THREE.TorusGeometry(12.5,.55,6,64),glowMat(PEACH,1.6));halo.rotation.x=Math.PI/2;halo.position.y=H+3;g.add(halo);
   const ocu=new THREE.Mesh(new THREE.CircleGeometry(6.6,8),glowMat(0xbff8ff,.9,{op:.7,add:true}));ocu.rotation.x=-Math.PI/2;ocu.position.y=H+5;g.add(ocu);
   const beam=new THREE.Mesh(new THREE.CylinderGeometry(9,5.5,60,24,1,true),beamMat(0x9ff6ff,.045));beam.position.y=H+35;g.add(beam);
   scene.add(g);L.mbs={g,a:V(42,16,28),r:24};}
  function beamMat(hex,k){return new THREE.ShaderMaterial({transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,side:THREE.DoubleSide,uniforms:{uC:{value:new THREE.Color(hex)},uK:{value:k}},
    vertexShader:`varying vec2 vU;void main(){vU=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`uniform vec3 uC;uniform float uK;varying vec2 vU;void main(){gl_FragColor=vec4(uC*uK*pow(1.-vU.y,1.6)*(1.-vU.y*.2),1.);}`})}

  /* filler city */
  {const occ=Object.values(L).map(l=>l.g.position);const boxes=[];
   for(let gx=-12;gx<=12;gx++)for(let gz=-16;gz<=5;gz++){const cx=gx*14,cz=gz*14;
     if(occ.some(p=>Math.hypot(p.x-cx,p.z-cz)<15))continue;if(Math.hypot(cx-42,cz-28)<38||Math.hypot(cx+44,cz-8)<20)continue;if(Math.abs(cz-70)<8)continue;
     const fr=cz>-10?Math.max(.25,1-(cz+10)/70):1;
     const core=Math.exp(-Math.pow(Math.hypot(cx*.9,(cz+35)*.75)/70,2)),mid=Math.exp(-Math.pow(Math.hypot(cx-20,cz+110)/40,2));
     const n=R()<.35?2:1;for(let k=0;k<n;k++){const w=n>1?4+R()*3:6+R()*5,d=n>1?4+R()*3:6+R()*5;let h=(3+R()*6+R()*(core*38+mid*34))*fr;if(R()<.07&&fr>.9)h*=1.6;
       const ox=n>1?(k?3:-3):(R()-.5)*2,oz=(R()-.5)*2;boxes.push([cx+ox,cz+oz,w,h,d])}}
   for(let i=0;i<700;i++){const a=R()*Math.PI*2,r=180+R()*320;const cx=Math.cos(a)*r,cz=Math.sin(a)*r-40;if(cz>120&&Math.abs(cx)<200)continue;boxes.push([cx,cz,5+R()*10,3+R()*R()*22,5+R()*10])}
   const geo=new THREE.BoxGeometry(1,1,1);geo.translate(0,.5,0);
   const im=new THREE.InstancedMesh(geo,fm({lit:.2,col:.95,fl:1.15,base:0x0a0c15,gain:.85}),boxes.length);const m4=new THREE.Matrix4();
   boxes.forEach((b,i)=>{m4.makeScale(b[2],b[3],b[4]);m4.setPosition(b[0],0,b[1]);im.setMatrixAt(i,m4)});scene.add(im);
   const avs=boxes.filter(b=>b[3]>30);const ag=new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute(avs.flatMap(b=>[b[0],b[3]+.6,b[1]]),3));
   const am=new THREE.PointsMaterial({color:new THREE.Color(0xff2a1a).multiplyScalar(4),size:1.1,sizeAttenuation:true,fog:true});scene.add(new THREE.Points(ag,am));anim.push(t=>am.opacity=1,t=>{am.size=((t%2)<1)?1.1:.25})}

  /* traffic */
  const TN=900,tp=new Float32Array(TN*3),tc=new Float32Array(TN*3),tv=[];
  for(let i=0;i<TN;i++){const alongX=R()<.5,lane=Math.round((R()-.5)*30)*14+7,off=(R()<.5?-.5:.5);const s=(R()<.5?1:-1)*(6+R()*8);const red=s>0===(off>0);
    tv.push({alongX,lane:lane+off,p:(R()-.5)*420,s});const c=red?new THREE.Color(1,.12,.06).multiplyScalar(2.5):new THREE.Color(1,.85,.6).multiplyScalar(2.2);tc.set([c.r,c.g,c.b],i*3)}
  const tg=new THREE.BufferGeometry();tg.setAttribute('position',new THREE.BufferAttribute(tp,3));tg.setAttribute('color',new THREE.BufferAttribute(tc,3));
  scene.add(new THREE.Points(tg,new THREE.PointsMaterial({size:.7,vertexColors:true,sizeAttenuation:true,fog:true,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false})));
  const stepTraffic=dt=>{tv.forEach((v,i)=>{v.p+=v.s*dt;if(v.p>210)v.p-=420;if(v.p<-210)v.p+=420;if(v.alongX)tp.set([v.p,.4,v.lane-35],i*3);else tp.set([v.lane,.4,v.p-35],i*3)});tg.attributes.position.needsUpdate=true};

  /* MARTA elevated line + train streak */
  const TZ=70,TY=6;
  {const tr=new THREE.Mesh(new THREE.BoxGeometry(520,.6,2.2),new THREE.MeshBasicMaterial({color:0x0b0d14,fog:true}));tr.position.set(0,TY-.6,TZ);scene.add(tr);
   const ed=new THREE.Mesh(new THREE.BoxGeometry(520,.12,.12),glowMat(TEAL,.7));ed.position.set(0,TY-.25,TZ+1.15);scene.add(ed);
   for(let x=-252;x<=252;x+=14){const p=new THREE.Mesh(new THREE.BoxGeometry(.8,TY-.6,.8),new THREE.MeshBasicMaterial({color:0x090b11,fog:true}));p.position.set(x,(TY-.6)/2,TZ);scene.add(p)}}
  const train=new THREE.Group();scene.add(train);
  {const cm=new THREE.MeshBasicMaterial({color:0x1a1e28,fog:true}),wm=glowMat(0xeaf6ff,2.4);
   for(let i=0;i<6;i++){const c=new THREE.Mesh(new THREE.BoxGeometry(5.2,1.7,1.8),cm);c.position.set(-i*5.5,1,0);train.add(c);const w=new THREE.Mesh(new THREE.BoxGeometry(4.6,.5,1.85),wm);w.position.set(-i*5.5,1.25,0);train.add(w)}
   const hl=new THREE.Mesh(new THREE.SphereGeometry(.35,8,6),glowMat(0xffffff,6));hl.position.set(2.7,1,0);train.add(hl);
   const st=new THREE.Mesh(new THREE.PlaneGeometry(120,1.4),new THREE.ShaderMaterial({transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,side:THREE.DoubleSide,
     vertexShader:`varying vec2 vU;void main(){vU=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
     fragmentShader:`varying vec2 vU;void main(){float a=pow(vU.x,3.)*(1.-abs(vU.y-.5)*2.);vec3 c=mix(vec3(1.,.4,.2),vec3(.8,1.,1.),pow(vU.x,6.));gl_FragColor=vec4(c*a*2.2,1.);}`}));
   st.position.set(-60-30,1.1,0);train.add(st);const st2=st.clone();st2.rotation.x=Math.PI/2;train.add(st2);
   train.position.set(-200,TY,TZ)}

  /* searchlights */
  const lights=[];[[-90,-120,0xbfe9ff],[110,-150,0xffd2b0],[-140,-40,0x9ff6ff],[150,10,0xffc2a0]].forEach(([x,z,c],i)=>{const m=new THREE.Mesh(new THREE.CylinderGeometry(9,.6,320,20,1,true),beamMat(c,.075));m.geometry.translate(0,160,0);m.position.set(x,0,z);scene.add(m);lights.push({m,ph:i*1.7})});

  /* haze */
  const hazeM=new THREE.ShaderMaterial({transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,side:THREE.DoubleSide,uniforms:{uT:{value:0},uK:{value:1}},
    vertexShader:`varying vec2 vU;varying vec3 vW;void main(){vU=uv;vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader:`uniform float uT,uK;varying vec2 vU;varying vec3 vW;${NOISE}
void main(){float n=fbm(vW.xz*.012+vec2(vW.y*.02,0.)+vec2(uT*.015,uT*.006))*fbm(vW.xy*.02-uT*.01);
float e=smoothstep(0.,.15,vU.x)*smoothstep(1.,.85,vU.x)*smoothstep(0.,.2,vU.y)*smoothstep(1.,.3,vU.y);
gl_FragColor=vec4(vec3(.55,.28,.3)*n*e*.11*uK,1.);}`});
  [-130,-70,-10,50].forEach(z=>{const p=new THREE.Mesh(new THREE.PlaneGeometry(560,70),hazeM);p.position.set(0,24,z);scene.add(p)});
  const mist=new THREE.Mesh(new THREE.PlaneGeometry(700,500),hazeM.clone());mist.material.uniforms.uK.value=1.6;mist.rotation.x=-Math.PI/2;mist.position.set(0,3,-40);scene.add(mist);
  anim.push(t=>{hazeM.uniforms.uT.value=t;mist.material.uniforms.uT.value=t});

  /* post */
  const composer=new EffectComposer(renderer);composer.addPass(new RenderPass(scene,camera));
  const bloom=new UnrealBloomPass(new THREE.Vector2(512,512),.95,.6,.72);composer.addPass(bloom);composer.addPass(new OutputPass());
  const fin=new ShaderPass({uniforms:{tDiffuse:{value:null},uT:{value:0},uR:{value:new THREE.Vector2(1,1)}},
    vertexShader:`varying vec2 vU;void main(){vU=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`uniform sampler2D tDiffuse;uniform float uT;uniform vec2 uR;varying vec2 vU;
float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
void main(){vec2 d=vU-.5;float r=dot(d,d);vec2 o=d*r*.012;
vec3 c=vec3(texture2D(tDiffuse,vU+o).r,texture2D(tDiffuse,vU).g,texture2D(tDiffuse,vU-o).b);
c*=1.-smoothstep(.12,.75,r*1.3)*.55;c+=(h(vU*uR+fract(uT*7.))-.5)*.045;gl_FragColor=vec4(c,1.);}`});
  composer.addPass(fin);

  /* scroll-scrubbed 180° drone orbit; footage cylinder stays behind the towers */
  const sm={x:0,y:0},tmp=V(0,0,0),lk=V(0,0,0);
  function resize(){const w=canvas.clientWidth||innerWidth,h=canvas.clientHeight||innerHeight;renderer.setPixelRatio(Math.min(devicePixelRatio,mobile()?1.25:1.75));renderer.setSize(w,h,false);composer.setPixelRatio(renderer.getPixelRatio());composer.setSize(w,h);
    camera.aspect=w/h;camera.fov=camera.aspect<.8?52:camera.aspect<1.2?42:32;camera.updateProjectionMatrix();fin.uniforms.uR.value.set(w,h)}
  resize();
  let last=0;
  function render(t,dt,p,ms){const k=mobile()?'m':'d';const e=p<.5?4*p*p*p:1-Math.pow(-2*p+2,3)/2;const pe=lerp(p,e,.65);
    sm.x+=(ms.x-sm.x)*(1-Math.exp(-1.15*dt));sm.y+=(ms.y-sm.y)*(1-Math.exp(-1.15*dt));
    const ang=pe*Math.PI,rad=k==='m'?214:188,amp=k==='m'?2:4.5;
    const alt=(k==='m'?22:16)+pe*(k==='m'?20:28)+Math.sin(pe*Math.PI)*(k==='m'?8:12);
    tmp.set(ORB.x+Math.sin(ang)*rad+sm.x*amp+Math.sin(t*.09)*.7,alt-sm.y*amp*.4+Math.sin(t*.07)*.35,ORB.z+Math.cos(ang)*rad+Math.cos(t*.06)*.5);
    lk.set(ORB.x+Math.sin(ang)*16+sm.x*amp*.35,lerp(k==='m'?32:40,52,Math.sin(pe*Math.PI))-sm.y*amp*.2,ORB.z+Math.cos(ang)*14);
    camera.position.copy(tmp);camera.lookAt(lk);camera.rotateZ(Math.sin(ang)*.045);
    skyRig.rotation.y=ang;
    const d=Math.max(0,t-last);last=t;stepTraffic(Math.min(dt||d,.1));
    train.position.x=((t*38)%420)-210;
    lights.forEach(l=>{l.m.rotation.z=Math.sin(t*.23+l.ph)*.38;l.m.rotation.x=Math.cos(t*.19+l.ph*1.3)*.22});
    facades.forEach(f=>f.uniforms.uT.value=t);anim.forEach(f=>f(t));fin.uniforms.uT.value=t;
    composer.render()}
  const pv=V(0,0,0);
  function project(key){const l=L[key];pv.copy(l.a).project(camera);const w=canvas.clientWidth||innerWidth,h=canvas.clientHeight||innerHeight;
    const x=(pv.x*.5+.5)*w,y=(-pv.y*.5+.5)*h;return{x,y,vis:pv.z<1&&x>20&&x<w-20&&y>70&&y<h-20}}
  return {info,render,resize,project};
}
function lerp(a,b,t){return a+(b-a)*t}
