// GLSL for the land, the water and the falling soil. Three.js adds the #version line.
// Heights live in a texture (H: ground, water, rock, shadow; M: material weights: grass, dirt, loose, clay,
// and the rest is rock; S: top of the clay before digging) and each
// vertex finds its column from gl_VertexID, so the geometry itself never changes.
import { N, C } from '../sim.js';

const common = `precision highp float; precision highp int; precision highp sampler2D;
uniform mat4 projectionMatrix,viewMatrix; uniform vec3 cameraPosition;
uniform sampler2D H,M,S; uniform int wall,water,bands; uniform vec3 cur;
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

export const landFragment = common + `
in vec3 p; in vec4 mat; in float depth,shade,top,seam; in vec3 nrm; out vec4 o;
float hash(vec2 v){v=fract(v*vec2(123.34,345.45));v+=dot(v,v+34.3);return fract(v.x*v.y);}
float noise(vec2 v){vec2 i=floor(v),f=fract(v);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
// What the ground is made of at this height, on a map with clay: dirt, then bands of clay, then rock.
vec3 layers(){
  float wob=noise(vec2((p.x+p.z)*.5,p.y*2.))-.5, d=seam-p.y+wob*.5;
  if(p.y<top+.03) return vec3(.47,.47,.50)*(.8+.4*noise(vec2((p.x+p.z)*.8,p.y*5.)));
  vec3 c=d<0.?vec3(.55,.30,.16): d<3.5?vec3(.66,.27,.16): d<6.?vec3(.80,.66,.45): d<9.5?vec3(.52,.36,.40): vec3(.30,.27,.27);
  return c*(.88+.12*sin(p.y*9.+wob*3.)+.12*wob);
}
void main(){
  vec3 sun=normalize(vec3(-.8,.75,-.4)), n=normalize(nrm);
  vec3 turf=vec3(.40,.56,.20), packed=vec3(.55,.30,.16), loose=vec3(.74,.48,.27), rock=vec3(.47,.47,.50);
  if(water==1){
    if(wall==0&&depth<.004) discard;
    vec3 v=normalize(cameraPosition-p); float f=pow(1.-max(dot(n,v),0.),4.);
    float a=clamp(.45+depth*.4,0.,.93);
    vec3 c=mix(vec3(.24,.60,.66),vec3(.04,.27,.42),clamp(depth*.55,0.,1.));
    c=mix(c,vec3(.80,.92,.97),f*.7); c+=pow(max(dot(reflect(-sun,n),v),0.),90.)*.8;
    if(wall==1) c*=.85;
    a*=smoothstep(0.,.03,depth); o=vec4(c*a,a); return;
  }
  vec3 c; float g=noise(p.xz*5.)*.6+noise(p.xz*17.)*.4;
  if(wall==1){ // cutaway: strata from the layer heights
    if(bands==1){ o=vec4(pow(layers()*.85,vec3(.95)),1); return; }
    float rockTop=top, bed=noise(vec2((p.x+p.z)*.8,p.y*5.));
    c=p.y<rockTop?rock*(.62+.25*bed):packed*(.62+.3*bed+.12*sin(p.y*7.+bed*2.));
    o=vec4(pow(c,vec3(.95)),1); return;
  }
  float bare=max(0.,1.-mat.r-mat.g-mat.b-mat.a);
  c=(turf*(.82+.36*g)*mat.r+packed*(.82+.36*g)*mat.g+loose*(.78+.44*g)*mat.b+rock*(.8+.4*g)*bare+(bands==1?layers()*(.82+.36*g):packed)*mat.a)/max(.001,mat.r+mat.g+mat.b+mat.a+bare);
  if(bands==1){ // a cut wall is one tall triangle from rim to floor: colour it by height, not by what is at its ends
    float flatness=abs(normalize(cross(dFdx(p),dFdy(p))).y); c=mix(layers()*(.82+.36*g),c,smoothstep(.4,.65,flatness)); }
  float lit=max(dot(n,sun),0.)*(1.-smoothstep(.02,.35,shade));
  c*=vec3(.42,.48,.58)*(.65+.35*n.y)+vec3(1.12,1.02,.84)*lit*.95;
  c=mix(c,c*vec3(.55,.6,.62),smoothstep(.0,.05,depth));
  if(cur.z>0.){float d=abs(distance(p.xz,cur.xy)-cur.z); c=mix(vec3(1),c,smoothstep(.05,.13,d));}
  o=vec4(pow(c,vec3(.88)),1);
}`;

export const soilVertex = common + `
in vec3 position; uniform float px; void main(){gl_Position=projectionMatrix*viewMatrix*vec4(position,1);gl_PointSize=px/gl_Position.w;}`;

export const soilFragment = common + `
out vec4 o; void main(){vec2 d=gl_PointCoord-.5; if(dot(d,d)>.25)discard; o=vec4(vec3(.72,.46,.26)*(1.1-gl_PointCoord.y*.5),1);}`;
