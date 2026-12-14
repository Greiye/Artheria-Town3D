// Pixel-art "card" trees: camera-facing quads that turn only about the Y axis, so trunks stay
// upright from any view. Sized in metres, nearest-filtered, alpha-tested, one draw call per kind.

import * as THREE from 'three';

// Height range in metres for each sprite. Width follows the sprite's own aspect ratio.
export const TREE_KINDS = {
  // spruce: { url: new URL('../assets/sprites/spruce.png', import.meta.url).href, height: [14, 22] }, // add once its licence is confirmed
  broadleaf: { url: new URL('../assets/sprites/broadleaf.png', import.meta.url).href, height: [9, 14] },
  palm: { url: new URL('../assets/sprites/palm.png', import.meta.url).href, height: [11, 16] },
};

const loader = new THREE.TextureLoader();
const cache = new Map();
function texture(url) {
  if (!cache.has(url)) {
    cache.set(url, loader.loadAsync(url).then(t => {
      t.magFilter = THREE.NearestFilter;
      t.minFilter = THREE.NearestFilter;
      t.generateMipmaps = false;
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    }));
  }
  return cache.get(url);
}

/** Y-axis billboard material: the quad's x runs along the camera's horizontal right vector. */
function billboardMaterial(map) {
  const mat = new THREE.MeshBasicMaterial({ map, alphaTest: 0.5, side: THREE.DoubleSide });
  mat.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', `
      vec3 centre = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
      float sx = instanceMatrix[0].x, sy = instanceMatrix[1].y; // no rotation, so these are the signed scales
      vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
      vec3 right = normalize(vec3(camRight.x, 0.0, camRight.z) + vec3(1e-5, 0.0, 0.0));
      vec3 world = centre + right * position.x * sx + vec3(0.0, 1.0, 0.0) * position.y * sy;
      vec4 mvPosition = viewMatrix * vec4(world, 1.0);
      gl_Position = projectionMatrix * mvPosition;
    `);
  };
  return mat;
}

/**
 * @param points [[x, y]] model points
 * @param mix    { spruce: 0.5, palm: 0.3, ... } weights
 */
export async function buildCardTrees(points, mix, rng) {
  const group = new THREE.Group();
  group.name = 'trees';
  const kinds = Object.keys(mix).filter(k => TREE_KINDS[k] && mix[k] > 0);
  const total = kinds.reduce((s, k) => s + mix[k], 0);
  const buckets = Object.fromEntries(kinds.map(k => [k, []]));
  for (const p of points) {
    let r = rng() * total;
    const k = kinds.find(k => (r -= mix[k]) <= 0) || kinds[0];
    buckets[k].push(p);
  }
  const materials = [];
  const quad = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);

  // Soft round shadows under each tree (cards cast no real shadow).
  const blobMat = new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.18, depthWrite: false });
  const blobs = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 10).rotateX(-Math.PI / 2), blobMat, Math.max(1, points.length));
  let bi = 0;
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p3 = new THREE.Vector3();

  for (const k of kinds) {
    const pts = buckets[k];
    if (!pts.length) continue;
    const tex = await texture(TREE_KINDS[k].url);
    const aspect = tex.image.width / tex.image.height;
    const mat = billboardMaterial(tex);
    materials.push(mat);
    const mesh = new THREE.InstancedMesh(quad, mat, pts.length);
    const [h0, h1] = TREE_KINDS[k].height;
    pts.forEach((p, i) => {
      const h = rng.range(h0, h1), w = h * aspect * (rng() < 0.5 ? -1 : 1); // mirror half of them
      p3.set(p[0], 0, -p[1]);
      mesh.setMatrixAt(i, m4.compose(p3, q, s.set(w, h, 1)));
      blobs.setMatrixAt(bi++, m4.compose(p3.setY(0.95), q, s.set(Math.abs(w) * 0.42, 1, Math.abs(w) * 0.3)));
    });
    mesh.frustumCulled = false; // instance bounds ignore the billboard turn
    group.add(mesh);
  }
  blobs.count = bi;
  group.add(blobs);

  return {
    group,
    setNight(night) { for (const m of materials) m.color.set(night ? '#5b6b98' : '#ffffff'); blobMat.opacity = night ? 0.08 : 0.18; },
  };
}
