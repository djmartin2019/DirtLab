// Draws the sim's diamonds. They never move: soil hides them until it is dug away.
import * as THREE from 'three';

export function createGems(scene) {
  const top = new THREE.ConeGeometry(0.5, 0.22, 8, 1, true).translate(0, 0.11, 0), point = new THREE.ConeGeometry(0.5, 0.55, 8, 1, true).rotateX(Math.PI).translate(0, -0.275, 0);
  const material = new THREE.MeshPhongMaterial({ color: 0x9fe8ff, emissive: 0x2a9fd0, emissiveIntensity: 0.55, specular: 0xffffff, shininess: 120, flatShading: true }); // some light of its own: pits are dark
  const at = new THREE.Matrix4(), spot = new THREE.Vector3(), turn = new THREE.Quaternion(), size = new THREE.Vector3();
  let shown = null, meshes = [];
  function place(sim) {
    if (shown === sim.gems) return;
    shown = sim.gems;
    for (const m of meshes) { scene.remove(m); m.dispose(); }
    meshes = !shown.length ? [] : [top, point].map(geometry => {
      const m = new THREE.InstancedMesh(geometry, material, shown.length); m.renderOrder = 2; m.frustumCulled = false;
      shown.forEach((g, i) => m.setMatrixAt(i, at.compose(spot.set(g.x, g.y + g.size * 0.35, g.z), turn.setFromEuler(new THREE.Euler(0.5 * Math.sin(i * 2), i * 1.7, 0.5 * Math.cos(i * 3))), size.setScalar(g.size * 1.3))));
      scene.add(m); return m;
    });
  }
  return { place };
}
