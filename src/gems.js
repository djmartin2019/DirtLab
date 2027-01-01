// Draws the sim's gems as what they are in the park: lost marbles. They never move: soil hides them until it is dug away.
import * as THREE from 'three';
import { shiny } from './parts.js';

const TWISTS = [0xffb52e, 0x2f8fff, 0xff4a3a, 0x35c46a, 0xb45cff, 0xffffff];

// Clear glass with a coloured twist through the middle. It has some light of its own, because pits are dark.
function glass() {
  const m = shiny(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.06, envMapIntensity: 1.5 }));
  m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt, vEye; varying vec3 vTwist;').replace('#include <begin_vertex>', `#include <begin_vertex>
vAt=position; vTwist=instanceColor; mat4 m=modelMatrix*instanceMatrix; vEye=normalize(transpose(mat3(m))*(cameraPosition-(m*vec4(position,1.)).xyz));`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt, vEye; varying vec3 vTwist; float twist;').replace('#include <color_fragment>', `
  twist=0.; vec3 in_=normalize(vAt), step_=-normalize(vEye+in_*.6)*.11; vec3 q=in_*.97; // look into the glass: walk through it and add up the twist
  for(int i=0;i<14;i++){ q+=step_; if(dot(q,q)>1.) break; float a=atan(q.z,q.x)+q.y*2.6, r=length(q.xz); twist+=smoothstep(.35,.95,cos(a*3.))*smoothstep(.78,.5,r)*smoothstep(.95,.7,abs(q.y)); }
  twist=clamp(twist*.34,0.,1.); diffuseColor.rgb=mix(vec3(.50,.66,.62),vTwist,twist);`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance+=mix(vec3(.06,.12,.11),vTwist*.45,twist);');
  };
  return m;
}

export function createGems(scene) {
  const ball = new THREE.SphereGeometry(1, 28, 20), material = glass(), pose = new THREE.Matrix4(), spot = new THREE.Vector3(), turn = new THREE.Quaternion(), size = new THREE.Vector3(), color = new THREE.Color();
  let shown = null, mesh = null;
  function place(sim) {
    if (shown === sim.gems) return;
    shown = sim.gems;
    if (mesh) { scene.remove(mesh); mesh.dispose(); mesh = null; }
    if (!shown.length) return;
    mesh = new THREE.InstancedMesh(ball, material, shown.length); mesh.renderOrder = 2; mesh.frustumCulled = false; mesh.receiveShadow = true;
    shown.forEach((g, i) => {
      const r = g.size * 0.62;
      mesh.setMatrixAt(i, pose.compose(spot.set(g.x, g.y + r * 0.8, g.z), turn.setFromEuler(new THREE.Euler(i * 1.3, i * 1.7, i * 0.9)), size.setScalar(r)));
      mesh.setColorAt(i, color.set(TWISTS[i % TWISTS.length]));
    });
    scene.add(mesh);
  }
  return { place };
}
