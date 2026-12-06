// Depth-aware transparent water with analytic sky reflection and fine wind ripples.
export const WATER_VERT=`
varying vec3 vWorld;
void main(){vec4 wp=modelMatrix*vec4(position,1.0);vWorld=wp.xyz;gl_Position=projectionMatrix*viewMatrix*wp;}
`;
export const WATER_FRAG=`
uniform float uTime,uMapSize,uFogDensity;
uniform sampler2D uFow,uDepth;
uniform vec3 uSunDir,uFogColor,uDeep,uShallow,uSky;
varying vec3 vWorld;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
void main(){
  vec2 p=vWorld.xz,uv=p/uMapSize;
  float t=uTime,dist=distance(cameraPosition,vWorld);
  float inside=step(0.0,uv.x)*step(uv.x,1.0)*step(0.0,uv.y)*step(uv.y,1.0);
  float depth=mix(1.0,texture2D(uDepth,(p+.5)/(uMapSize+1.0)).r,inside);
  vec2 grad=vec2(0.0);
  grad+=vec2(.92,.38)*cos(dot(p,vec2(.92,.38))*.85-t*.72)*.047;
  grad+=vec2(-.38,.92)*cos(dot(p,vec2(-.38,.92))*1.55+t*.93)*.027;
  grad+=vec2(.76,-.65)*cos(dot(p,vec2(.76,-.65))*3.7-t*1.2)*.018;
  float detail=1.0-smoothstep(30.0,110.0,dist);
  grad+=vec2(.8,.6)*cos(dot(p,vec2(.8,.6))*9.0+t*1.9)*.012*detail;
  grad*=smoothstep(0.0,.12,depth)*.75+.25;
  vec3 n=normalize(vec3(-grad.x,1.0,-grad.y));
  vec3 v=normalize(cameraPosition-vWorld),refl=reflect(-v,n);
  float fres=.025+.975*pow(1.0-max(dot(n,v),0.0),5.0);
  vec3 sky=mix(uFogColor*.82,uSky*.72,smoothstep(0.0,.75,refl.y));
  vec2 cloudUV=refl.xz/max(.22,refl.y+.35)*1.9+vec2(t*.002,0.0);
  float cloud=smoothstep(.55,.82,noise(cloudUV)*.65+noise(cloudUV*2.3)*.35);
  sky=mix(sky,vec3(.79,.84,.85),cloud*.35);
  vec3 transmitted=mix(uShallow,uDeep,1.0-exp(-depth*3.7));
  float caustic=pow(max(0.0,sin(p.x*3.3+t*.4+sin(p.y*2.1))*sin(p.y*3.7-t*.5+sin(p.x*2.4))),8.0);
  transmitted+=vec3(.10,.14,.11)*caustic*(1.0-smoothstep(.08,.38,depth))*.23;
  vec3 col=mix(transmitted,sky,clamp(fres*.78,0.0,.78));
  float ripple=sin(dot(p,vec2(.74,.42))*3.2-t*.62+noise(p*.34)*2.5);
  float ripple2=sin(dot(p,vec2(-.22,.85))*5.1+t*.78);
  col*=.97+.03*ripple+.018*ripple2;
  col+=vec3(.012,.018,.019)*pow(max(0.0,ripple*ripple2),8.0)*noise(p*.7+vec2(t*.04,0.0))*(.30+.15*detail);
  vec3 hv=normalize(uSunDir+v);
  float sun=pow(max(dot(n,hv),0.0),220.0);
  col+=vec3(1.0,.91,.73)*sun*.65;
  // Broken, narrow foam only on the shallows; no contour rings over open water.
  float shore=1.0-smoothstep(.012,.085,depth);
  float breakUp=smoothstep(.42,.76,noise(p*2.8+vec2(t*.10,-t*.08)));
  float foam=shore*breakUp*.38*inside;
  col=mix(col,vec3(.83,.88,.84),foam);
  float alpha=mix(.28,.95,smoothstep(0.0,.50,depth));
  alpha=clamp(alpha+fres*.25+foam*.25,0.0,1.0);
  float fw=texture2D(uFow,clamp(uv,0.0,1.0)).r;
  vec2 fo=max(-uv,uv-1.0);
  fw=mix(fw,1.0,smoothstep(.5,7.0,max(max(fo.x,fo.y),0.0)*uMapSize));
  col*=mix(.05,1.0,fw);
  float fog=1.0-exp(-uFogDensity*uFogDensity*dist*dist*.55);
  gl_FragColor=vec4(mix(col,uFogColor,fog),alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
