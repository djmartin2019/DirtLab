// GLSL for the land, the water and the falling soil. Three.js adds the #version line.
// Heights live in a texture (H: ground, water, rock, shadow; M: material weights: grass, dirt, loose, clay,
// and the rest is rock; S: top of the clay before digging) and each
// vertex finds its column from gl_VertexID, so the geometry itself never changes.
import { N, C } from '../sim.js';
import { SHADE } from './park.js';

const grain = `float hash(vec2 v){v=fract(v*vec2(123.34,345.45));v+=dot(v,v+34.3);return fract(v.x*v.y);}
float noise(vec2 v){vec2 i=floor(v),f=fract(v);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
`;
const common = `precision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DShadow;
uniform mat4 projectionMatrix,viewMatrix; uniform vec3 cameraPosition;
uniform sampler2D H,M,S; uniform int wall,water,bands; uniform vec3 cur;
uniform int photo,sand; uniform vec3 sun; uniform sampler2DShadow shadowMap; uniform mat4 shadowMatrix; // from photo.js
const int N=${N}; const float C=${C};
`;

export const landVertex = common + `
out vec3 p; out vec4 mat; out float depth,shade,top,seam; out vec3 nrm;
vec4 at(ivec2 q){return texelFetch(H,clamp(q,ivec2(0),ivec2(N-1)),0);}
void main(){
  ivec2 q; float low=0.; vec3 wn=vec3(0,1,0);
  if(wall==1){ int e=(gl_VertexID/2)%(4*(N-1)), s=e/(N-1), t=e%(N-1);
    q = s==0?ivec2(t,0): s==1?ivec2(N-1,t): s==2?ivec2(N-1-t,N-1): ivec2(0,N-1-t); low=float(gl_VertexID%2);
  } else q=ivec2(gl_VertexID%N,gl_VertexID/N);
  vec4 h=at(q); float y=h.r; depth=h.g; top=h.r;
  if(water==1){ y=h.r+h.g;
    if(h.g<.008){ float m=-99.; ivec2 o[4]=ivec2[4](ivec2(1,0),ivec2(-1,0),ivec2(0,1),ivec2(0,-1));
      for(int i=0;i<4;i++){vec4 a=at(q+o[i]); if(a.g>=.008) m=max(m,a.r+a.g);}
      y=min(m<-50.?h.r-.1:m,h.r-.02); depth=0.; }
    if(low>0.) y=h.r;
  } else if(low>0.) y=-1.2;
  float k=water==1?1.:0.;
  vec4 l=at(q-ivec2(1,0)),r=at(q+ivec2(1,0)),u=at(q-ivec2(0,1)),d=at(q+ivec2(0,1));
  nrm=normalize(vec3(l.r+k*l.g-r.r-k*r.g,2.*C,u.r+k*u.g-d.r-k*d.g));
  mat=texelFetch(M,q,0); shade=h.a-h.r; p=vec3(float(q.x)*C,y,float(q.y)*C);
  top=h.b; seam=texelFetch(S,q,0).r; gl_Position=projectionMatrix*viewMatrix*vec4(p,1);
}`;

// Only its shape, for the sun's shadow map.
export const landShadowVertex = common + `
void main(){ivec2 q=ivec2(gl_VertexID%N,gl_VertexID/N);gl_Position=projectionMatrix*viewMatrix*vec4(float(q.x)*C,texelFetch(H,q,0).r,float(q.y)*C,1);}`;
export const landShadowFragment = `precision highp float; out vec4 o; void main(){o=vec4(1);}`;

// The photograph blurs and grades in linear light. These shaders pick their colours as they look on screen.
const develop = `vec3 develop(vec3 c){return photo==1?pow(max(c,0.),vec3(2.2)):c;}
`;

// crumbs: clumps, crumbs and grains, 0 to 1. sunlit: share of the sun that reaches p.
const sunshine = `float clumps(vec2 q){return noise(q*1.7)*.45+noise(q*4.3)*.35+noise(q*10.)*.2;}
float crumbs(vec3 q,float steep){return mix(clumps(q.xz),clumps(vec2(q.x+q.z,q.y*1.3)),steep);} // on a steep face the grain runs up it, or it would smear
// Light from the sky. Sand throws some of its own back into the shade, so that stays warm.
vec3 ambient(){return sand==1?vec3(.52,.495,.47):vec3(.46,.50,.58);}
float sunlit(vec3 n){ // share of the sun that gets here, softened at the edge
  vec3 s=(shadowMatrix*vec4(p+n*.09,1)).xyz; float t=1.2/float(textureSize(shadowMap,0).x), l=0.;
  for(int i=0;i<4;i++) l+=texture(shadowMap,vec3(s.xy+(vec2(i%2,i/2)-.5)*t*1.6,s.z-.0006)); // each is already a blend of four
  return l/4.;
}
`;

export const landFragment = common + develop + `
in vec3 p; in vec4 mat; in float depth,shade,top,seam; in vec3 nrm; out vec4 o;
${grain}// What the ground is made of at this height, on a map with clay: dirt, then bands of clay, then rock.
vec3 layers(){
  float wob=noise(vec2((p.x+p.z)*.5,p.y*2.))-.5, d=seam-p.y+wob*.5;
  if(p.y<top+.03) return vec3(.47,.47,.50)*(.8+.4*noise(vec2((p.x+p.z)*.8,p.y*5.)));
  vec3 c=d<0.?vec3(.55,.30,.16): d<3.5?vec3(.66,.27,.16): d<6.?vec3(.80,.66,.45): d<9.5?vec3(.52,.36,.40): vec3(.30,.27,.27);
  return c*(.88+.12*sin(p.y*9.+wob*3.)+.12*wob);
}
${sunshine}void main(){
  vec3 n=normalize(nrm);
  vec3 turf=vec3(.40,.56,.20), packed=vec3(.55,.30,.16), loose=vec3(.74,.48,.27), rock=vec3(.47,.47,.50);
  if(photo==1){ turf=vec3(.40,.46,.27); packed=vec3(.45,.33,.25); loose=vec3(.64,.52,.39); rock=vec3(.50,.49,.47); }
  if(sand==1){ turf=vec3(.73,.68,.59); loose=vec3(.79,.745,.66); packed=vec3(.56,.47,.37); rock=vec3(.55,.53,.50); }
  if(water==1){
    if(wall==0&&depth<.004) discard;
    vec3 v=normalize(cameraPosition-p); float f=pow(1.-max(dot(n,v),0.),4.);
    float a=clamp(.45+depth*.4,0.,.93);
    vec3 c=mix(vec3(.24,.60,.66),vec3(.04,.27,.42),clamp(depth*.55,0.,1.));
    c=mix(c,vec3(.80,.92,.97),f*.7); c+=pow(max(dot(reflect(-sun,n),v),0.),90.)*.8;
    if(wall==1) c*=.85;
    a*=smoothstep(0.,.03,depth); o=vec4(develop(c)*a,a); return;
  }
  vec3 c; float g=noise(p.xz*5.)*.6+noise(p.xz*17.)*.4;
  if(sand==1&&wall==0){ // clumps, crumbs and grains: bumps the sun can catch, not only colours
    float near=clamp(70./distance(cameraPosition,p),0.,1.), rough=.35+.65*mat.b;
    float steep=smoothstep(.72,.45,n.y); vec3 a=vec3(crumbs(p,steep),crumbs(p+vec3(.05,0,0),steep),crumbs(p+vec3(0,0,.05),steep));
    n=normalize(n+vec3(a.x-a.y,0,a.x-a.z)*1.5*rough*near);
    g=.5+(a.x-.5)*.35+(noise(mix(p.xz,vec2(p.x+p.z,p.y),step(.5,steep))*23.)-.5)*.5*near;
  }
  if(wall==1){ // cutaway: strata from the layer heights
    if(bands==1){ o=vec4(develop(pow(layers()*.85,vec3(.95))),1); return; }
    float rockTop=top, bed=noise(vec2((p.x+p.z)*.8,p.y*5.));
    c=p.y<rockTop?rock*(.62+.25*bed):packed*(.62+.3*bed+.12*sin(p.y*7.+bed*2.));
    o=vec4(develop(pow(c,vec3(.95))),1); return;
  }
  float bare=max(0.,1.-mat.r-mat.g-mat.b-mat.a);
  c=(turf*(.82+.36*g)*mat.r+packed*(.82+.36*g)*mat.g+loose*(.78+.44*g)*mat.b+rock*(.8+.4*g)*bare+(bands==1?layers()*(.82+.36*g):packed)*mat.a)/max(.001,mat.r+mat.g+mat.b+mat.a+bare);
  if(bands==1){ // a cut wall is one tall triangle from rim to floor: colour it by height, not by what is at its ends
    float flatness=abs(normalize(cross(dFdx(p),dFdy(p))).y); c=mix(layers()*(.82+.36*g),c,smoothstep(.4,.65,flatness)); }
  float lit=max(dot(n,sun),0.);
  if(photo==1) c*=ambient()*(.6+.4*n.y)+vec3(1.16,1.0,.78)*lit*sunlit(n);
  else c*=vec3(.42,.48,.58)*(.65+.35*n.y)+vec3(1.12,1.02,.84)*lit*(1.-smoothstep(.02,.35,shade))*.95;
  c=mix(c,c*vec3(.55,.6,.62),smoothstep(.0,.05,depth));
  if(cur.z>0.){float d=abs(distance(p.xz,cur.xy)-cur.z); c=mix(vec3(1),c,smoothstep(.05,.13,d));}
  o=vec4(develop(pow(c,vec3(.88))),1);
}`;

// Soil held by a machine: see heap.js. q is its own metres, so that the grain moves with the machine.
export const carriedVertex = common + `
in vec3 position,normal; uniform mat4 modelMatrix; out vec3 p,q,nrm;
#ifdef BELT
in mat4 instanceMatrix; uniform float passed; // heaps that have left the belt, so that each keeps its own grain as it goes
#endif
void main(){ mat4 to=modelMatrix; float own=0.;
#ifdef BELT
  to=modelMatrix*instanceMatrix; own=mod(float(gl_InstanceID)-passed,97.)*3.7;
#endif
  mat3 m=mat3(to); q=position*vec3(length(m[0]),length(m[1]),length(m[2]))+vec3(own,0,0); nrm=inverse(transpose(m))*normal;
  p=(to*vec4(position,1)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(p,1); }`;

export const carriedFragment = common + develop + `
in vec3 p,q,nrm; out vec4 o;
${grain}${sunshine}void main(){
  vec3 loose=sand==1?vec3(.79,.745,.66):photo==1?vec3(.64,.52,.39):vec3(.74,.48,.27), damp=sand==1?vec3(.56,.47,.37):photo==1?vec3(.45,.33,.25):vec3(.55,.30,.16);
  float steep=0.;
#ifdef UPRIGHT
  steep=smoothstep(.72,.45,abs(normalize(nrm).y)); // soil seen through the side of a silo
#endif
  vec3 a=vec3(crumbs(q*1.6,steep),crumbs(q*1.6+vec3(.06,0,0),steep),crumbs(q*1.6+vec3(0,0,.06),steep)), n=normalize(normalize(nrm)+vec3(a.x-a.y,0,a.x-a.z)*1.6);
  float g=.5+(a.x-.5)*.6+(noise(q.xz*25.)-.5)*.5;
  vec3 c=mix(loose,damp,smoothstep(.45,.75,noise(q.xz*2.6+q.y*2.+4.))*.55)*(.78+.44*g); // freshly dug: some of it still damp
  float lit=max(dot(n,sun),0.)*(photo==1?sunlit(n):1.);
  c*=photo==1?ambient()*(.6+.4*n.y)+vec3(1.16,1.0,.78)*lit:vec3(.42,.48,.58)*(.65+.35*n.y)+vec3(1.12,1.02,.84)*lit*.95;
  o=vec4(develop(pow(c,vec3(.88))),1);
}`;

// Falling soil. Each parcel the sim drops is drawn as a loose handful of crumbs, more of them for a bigger one.
// px: pixels across something 0.3 m wide, one metre from the lens.
export const HANDFUL = 30;
export const soilVertex = common + grain + `
in vec3 position; in float vol; uniform float px; out float tint,wet;
void main(){
  wet=0.; vec2 s=position.xz*7.3+float(gl_VertexID)*vec2(.731,1.137); // where a parcel is from above never changes, so its crumbs keep their places
  vec3 r=vec3(hash(s),hash(s+3.1),hash(s+7.7))*2.-1.; float wide=.16+.55*pow(vol,.3333), many=8.+vol*260.;
  tint=hash(s+5.3); gl_Position=projectionMatrix*viewMatrix*vec4(position+r*vec3(wide,wide*1.5,wide),1);
  float size=float(gl_VertexID)<many?mix(.05,.17,tint*tint)*(.8+.5*min(1.,vol*8.)):0.; if(size==0.) gl_Position=vec4(2,2,2,1);
  gl_PointSize=max(1.,px/.3*size/gl_Position.w);}`;
export const crumbVertex = common + `
in vec3 position,look; uniform float px; out float tint,wet; void main(){wet=look.z; tint=fract(float(gl_VertexID)*.37)*.9-.95; // darker than falling soil: fresh from underneath
  gl_Position=projectionMatrix*viewMatrix*vec4(position,1);gl_PointSize=max(1.,px/.3*look.x/gl_Position.w);}`;
export const soilFragment = common + develop + `
in float tint,wet; out vec4 o; void main(){vec2 d=gl_PointCoord-.5; if(dot(d,d)>.25)discard;
  if(wet>.5){o=vec4(develop(mix(vec3(.45,.66,.74),vec3(1),smoothstep(.16,.05,length(d+vec2(.12,.14))))),1);return;} // a drop, with a glint
  float lit=clamp(.62-d.y*.9-d.x*.35,0.,1.); o=vec4(develop((sand==1?vec3(.83,.78,.68):photo==1?vec3(.67,.52,.36):vec3(.72,.46,.26))*(.45+.62*lit)*(.82+.3*tint)),1);}`;

// Dust and exhaust: soft round puffs. look: size in metres, strength, and 1 for smoke.
export const puffVertex = common + `
in vec3 position,look; uniform float px; out vec3 l; out float id; void main(){l=look;id=float(gl_VertexID);gl_Position=projectionMatrix*viewMatrix*vec4(position,1);gl_PointSize=px/.3*look.x/gl_Position.w;}`;
export const puffFragment = common + grain + develop + `
in vec3 l; in float id; out vec4 o; void main(){vec2 d=gl_PointCoord*2.-1.; float r=dot(d,d); if(r>1.)discard;
  float a=l.y*(1.-r)*(1.-r)*(.6+.8*noise(gl_PointCoord*4.+l.x*3.)); vec3 c=l.z>.5?vec3(.34,.33,.32):sand==1?vec3(.98,.93,.83):vec3(.82,.69,.53);
  o=vec4(develop(c*(1.05-.25*gl_PointCoord.y)),1)*a;}`;

// ---------- the lawn around the land: see grounds.js. Far off it fades into the one the photograph has behind everything.
// kind: 1 for the bank cut at the edge of the land, and how worn the grass is.
// The photo look's grass in the brighter green of the plain look.
export const PLAIN_GRASS = 'vec3(.717,.905,.548)';
const farLawn = `vec3 turfAt(vec2 g){return mix(vec3(.135,.19,.055),vec3(.235,.275,.09),noise(g*.03)*.6+noise(g*.09)*.4);}
`;
export const lawnVertex = `precision highp float; in vec3 position,normal; in vec2 kind; uniform mat4 projectionMatrix,viewMatrix; out vec3 p,nrm; out vec2 k; void main(){p=position;nrm=normal;k=kind;gl_Position=projectionMatrix*viewMatrix*vec4(p,1);}`;
export const lawnFragment = `precision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DShadow;
in vec3 p,nrm; in vec2 k; out vec4 o; uniform int photo,sand; uniform vec3 sun; uniform vec2 turned; uniform sampler2DShadow shadowMap; uniform mat4 shadowMatrix; uniform vec3 cameraPosition; uniform sampler2D shade;
${grain}${farLawn}${develop}void main(){
  const float W=${(N - 1) * C}; vec2 off=max(-p.xz,p.xz-W), m=p.xz-W*.5; float out_=length(max(off,0.));
  float far=length(m), near=clamp(90./distance(cameraPosition,p),0.,1.); vec3 n=normalize(nrm);
  float l=1.-.85*(sand==1?1.:smoothstep(1.,24.,out_+(noise(p.xz*.12)-.5)*14.))*texture(shade,m/${SHADE.toFixed(1)}+.5).r; // trees do not shade the land, so beside it their shade thins out
  if(photo==1){
    vec3 s=(shadowMatrix*vec4(p+n*.12,1)).xyz;
    if(all(greaterThan(s,vec3(0)))&&all(lessThan(s,vec3(1)))){ float q=0.; for(int i=0;i<4;i++) q+=texture(shadowMap,vec3(s.xy+(vec2(i%2,i/2)-.5)*.0005,s.z-.0008)); l=min(l,q/4.); }
  }
  float lit=max(dot(n,sun),0.)*l; vec3 glow=photo==1?vec3(.46,.50,.58)*(.6+.4*n.y)+vec3(1.16,1.,.78)*lit:vec3(.42,.48,.58)*(.65+.35*n.y)+vec3(1.12,1.02,.84)*lit*.95;
  if(k.x>.5){ // earth, where the land has been dug away from the lawn
    float bed=noise(vec2((p.x+p.z)*.8,p.y*5.)); o=vec4(develop(pow((photo==1?vec3(.45,.33,.25):vec3(.55,.30,.16))*(.7+.3*bed+.1*sin(p.y*7.+bed*2.))*glow,vec3(.95))),1); return; }
  vec3 c=turfAt(p.xz); float green=1.;
  c*=1.+near*(noise(p.xz*3.)*.9+noise(p.xz*vec2(9.,7.))*.9-.85);
  if(sand==1) c=mix(c,vec3(.56,.47,.31),smoothstep(.45,.75,noise(p.xz*.8)*.55+noise(p.xz*3.1)*.3+.35*(1.-out_/7.))*smoothstep(7.,1.,out_)*.8); // sand kicked over the edge
  vec2 g=mat2(turned.x,turned.y,-turned.y,turned.x)*m+W*.5; // the park's own directions
  float way=abs(g.y+215.+38.*sin(g.x*.0085+.6)), edge=noise(p.xz*.35)*3.; // a worn path, past the swings
  float path=1.-smoothstep(11.,15.,way+edge); green-=path; c=mix(c,vec3(.36,.29,.19)*(.8+.4*noise(p.xz*1.3)),path);
  if(sand==1){ vec2 d=p.xz-vec2(-135.,-45.); float lot=1.-smoothstep(26.,34.,length(d*vec2(1.,.9))+noise(p.xz*.13)*12.); green*=1.-lot; c=mix(c,vec3(.27,.19,.12)*(.75+.5*noise(p.xz*.6)),lot); } // a dirt lot, over there
  float slope=mix(1.,max(dot(n,sun),0.)/sun.y,smoothstep(1.,.98,n.y));
  if(photo==1) c*=mix(vec3(.30,.34,.42),vec3(1),l*slope); else c=pow(pow(c*1.5,vec3(1./2.2))*mix(vec3(.8),${PLAIN_GRASS},green)*glow,vec3(.88)); // lit like the land, and as green
  if(sand==0&&out_<34.){ // beside a dirt lot it is the same grass as on the land, and worn where that is
    float v=noise(p.xz*5.)*.6+noise(p.xz*17.)*.4, bare=smoothstep(.3,.6,k.y+(noise(p.xz*.5)-.5)*.5+(noise(p.xz*2.1)-.5)*.25);
    vec3 own=mix(photo==1?vec3(.40,.46,.27):vec3(.40,.56,.20),photo==1?vec3(.50,.44,.37):vec3(.55,.42,.28),bare)*(.82+.36*v);
    c=mix(develop(pow(own*glow,vec3(.88))),c,smoothstep(3.,34.,out_+(noise(p.xz*.2)-.5)*10.)*(1.-bare)); }
  float a=1.-smoothstep(700.,1500.,far); o=vec4(c*a,a);
}`;

// ---------- the photograph. See photo.js.
export const screenVertex = `precision highp float; in vec3 position; out vec2 uv; void main(){uv=position.xy*.5+.5;gl_Position=vec4(position,1);}`;

const darkroom = `precision highp float; precision highp sampler2D;
in vec2 uv; out vec4 o;
uniform sampler2D scene,depth; uniform vec2 planes,size; uniform mat4 unproject; uniform vec3 eye;
uniform float focus,dist,most,sharp,falloff,floorY;
${grain}// How far this point spreads, as a share of the height: blurAt() in lens.js. Below zero in front of the focus.
float spread(vec2 at){
  float z=planes.x*planes.y/(planes.y-(planes.y-planes.x)*texture(depth,at).r), d=z-focus;
  return sign(d)*most*(1.-exp(-max(0.,abs(d)-sharp)/dist*falloff));
}
${farLawn}// A stand-in for the park: a lawn, a line of trees and a pale sky, all far out of focus.
vec3 park(){
  vec4 q=unproject*vec4(uv*2.-1.,1,1); vec3 d=normalize(q.xyz/q.w-eye);
  float t=(eye.y-floorY)/max(-d.y,.001); vec2 g=eye.xz+d.xz*min(t,2000.);
  vec3 lawn=turfAt(g);
  float a=atan(d.x,d.z);
  vec3 trees=mix(vec3(.08,.12,.045),vec3(.21,.26,.11),noise(vec2(a*14.,d.y*26.))), sky=mix(vec3(.84,.86,.80),vec3(.30,.53,.80),smoothstep(.04,.42,d.y));
  vec3 up=mix(trees,sky,smoothstep(.08,.2,d.y+.06*noise(vec2(a*9.,3.))));
  return mix(lawn,up,smoothstep(-.05,.03,d.y));
}
vec3 seen(vec2 at){vec4 c=texture(scene,at);return c.a<.999?c.rgb+park()*(1.-c.a):c.rgb;}
`;

export const softenFragment = darkroom + `void main(){o=vec4(min(seen(uv),vec3(8)),spread(uv));}`;

// Each point gathers the neighbours whose blur reaches it. Things behind may not spill over something sharper in front.
export const gatherFragment = darkroom + `uniform sampler2D small;
void main(){
  vec4 here=texture(small,uv); vec3 sum=here.rgb; float n=1.,front=0.; const int TAPS=40;
  float px=1./(size.y*.5);
  for(int i=1;i<=TAPS;i++){
    float r=sqrt(float(i)/float(TAPS))*most, a=float(i)*2.39996323;
    vec4 s=texture(small,uv+vec2(cos(a)*size.y/size.x,sin(a))*r);
    float reach=abs(s.a); if(s.a>here.a) reach=min(reach,abs(here.a)*2.);
    float w=smoothstep(r-px,r+px,reach);
    sum+=mix(sum/n,s.rgb,w); n+=1.; front+=s.a<0.?w:0.;
  }
  o=vec4(sum/n,front/float(TAPS));
}`;

export const printFragment = darkroom + `uniform sampler2D soft;
void main(){
  vec3 c=seen(uv);
  if(most>0.){ vec4 b=texture(soft,uv); c=mix(c,b.rgb,max(smoothstep(.5,2.,abs(spread(uv))*size.y),min(1.,b.a*2.))); }
  c=mix(vec3(dot(c,vec3(.21,.72,.07))),c,1.08)*vec3(1.04,1.,.95);
  c=max(c,0.); c=mix(c,1.-exp(-(c-.6)/.4)*.4,step(.6,c));       // bright paint rolls off instead of clipping
  c=mix(c*12.92,1.055*pow(max(c,1e-5),vec3(1./2.4))-.055,step(.0031308,c));
  c=mix(c,c*c*(3.-2.*c),.22);                                  // a little more contrast
  vec2 v=uv-.5; c*=1.-.32*smoothstep(.15,.6,dot(v,v)*1.1);
  o=vec4(c+(hash(gl_FragCoord.xy)-.5)/255.,1);
}`;
