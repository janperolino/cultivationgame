import * as T from 'three';

export function hash(x:number,z:number){const n=Math.sin(x*127.1+z*311.7)*43758.5453;return n-Math.floor(n);}
export function noise(x:number,z:number){const ix=Math.floor(x),iz=Math.floor(z),fx=x-ix,fz=z-iz,u=fx*fx*(3-2*fx),v=fz*fz*(3-2*fz);return T.MathUtils.lerp(T.MathUtils.lerp(hash(ix,iz),hash(ix+1,iz),u),T.MathUtils.lerp(hash(ix,iz+1),hash(ix+1,iz+1),u),v);}
export function fbm(x:number,z:number){return noise(x,z)*.55+noise(x*2.07,z*2.07)*.27+noise(x*4.23,z*4.23)*.12+noise(x*8.61,z*8.61)*.06;}

/** Asymmetric escarpments: connected crests, steep faces, weathered shelves and cut gullies. */
export function rockyRidge(x:number,z:number,cx:number,cz:number,length:number,width:number,amplitude:number,angle:number){
 const dx=x-cx,dz=z-cz,c=Math.cos(angle),s=Math.sin(angle);
 const u=dx*c+dz*s,v=-dx*s+dz*c;
 const warp=(noise(u*.018+13,cz*.01)-.5)*width*1.1+(noise(u*.056,cz*.03)-.5)*width*.28;
 const across=v-warp;
 const cross=Math.exp(-Math.pow(Math.abs(across)/(width*(across>0?.62:1.35)),1.35));
 const ends=Math.exp(-Math.pow(u/length,4));
 const crest=.65+noise(u*.035,cz)*.5;
 const gully=Math.pow(1-Math.abs(noise(u*.14+across*.035,cz+6)*2-1),5);
 let h=amplitude*ends*cross*crest*(1-gully*.25);
 const shelf=6.5+noise(u*.03,cz+9)*4;
 const band=h/shelf,fract=band-Math.floor(band);
 const stepped=(Math.floor(band)+T.MathUtils.smoothstep(fract,.24,.64))*shelf;
 h=T.MathUtils.lerp(h,stepped,.65);
 return Math.max(0,h+(fbm(u*.27,v*.11)-.5)*Math.min(4,h*.09));
}

export function paintedRockMaterial(){
 const material=new T.MeshStandardMaterial({vertexColors:true,roughness:1});
 material.onBeforeCompile=shader=>{
  shader.vertexShader='varying vec3 paintWorld;\n'+shader.vertexShader;
  shader.vertexShader=shader.vertexShader.replace('#include <worldpos_vertex>','#include <worldpos_vertex>\npaintWorld=(modelMatrix*vec4(transformed,1.)).xyz;');
  shader.fragmentShader=`varying vec3 paintWorld;
  float ph(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}
  float pn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(ph(i),ph(i+vec3(1,0,0)),f.x),mix(ph(i+vec3(0,1,0)),ph(i+vec3(1,1,0)),f.x),f.y),mix(mix(ph(i+vec3(0,0,1)),ph(i+vec3(1,0,1)),f.x),mix(ph(i+vec3(0,1,1)),ph(i+vec3(1)),f.x),f.y),f.z);}
  `+shader.fragmentShader;
  shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
  vec3 wp=paintWorld;
  float broad=pn(wp*vec3(.13,.07,.13));
  float dry=pn(wp*vec3(2.4,.4,1.8));
  float grain=pn(wp*5.);
  float strata=fract(wp.y*.19+wp.x*.012+pn(wp*.04)*.24);
  float face=smoothstep(.18,.72,1.-abs(normalize(cross(dFdx(wp),dFdy(wp))).y));
  float crack=(1.-smoothstep(.02,.10,strata))*face;
  float lip=smoothstep(.76,.86,strata)*(1.-smoothstep(.9,.97,strata))*face;
  diffuseColor.rgb*=.76+broad*.34+dry*.13+grain*.07;
  diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.45,.57,.68),crack*.55);
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.65,.48,.27),lip*.19);
  `);
 };
 return material;
}
