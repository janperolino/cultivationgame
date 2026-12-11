import { fbm, rockyRidge } from './painted-relief';
export const SURFACE_W=650, SURFACE_D=520;
export function surfaceRiver(x:number){return -8+28*Math.sin(x/102)+15*Math.sin(x/51);}
export function surfaceHeight(x:number,z:number){
 const mountain=Math.max(
  rockyRidge(x,z,-45,-80,300,19,41,.13),
  rockyRidge(x,z,5,-135,310,24,83,.11),
  rockyRidge(x,z,-15,-205,300,28,117,.08),
  rockyRidge(x,z,-280,40,110,22,37,1.1),
  rockyRidge(x,z,270,75,110,22,43,1.05),
  rockyRidge(x,z,-120,210,90,22,19,-.1),
  rockyRidge(x,z,170,195,100,23,24,.2)
 );
 const d=Math.abs(z-surfaceRiver(x));
 const t=Math.min(1,Math.max(0,(d-5)/10));
 return (2+fbm(x*.025,z*.025)*2+mountain)*t*t*(3-2*t);
}
