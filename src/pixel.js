// Pixel-art look: render small, then blow up with nearest filtering, a limited palette
// and dark outlines where depth jumps (the ink line of hand-made iso tiles).

import * as THREE from 'three';

export class PixelPass {
  constructor({ levels = 7, outline = '#1b1020' } = {}) {
    this.target = new THREE.WebGLRenderTarget(1, 1, {
      minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: true,
      depthTexture: new THREE.DepthTexture(1, 1),
    });
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        tColor: { value: this.target.texture },
        tDepth: { value: this.target.depthTexture },
        texel: { value: new THREE.Vector2() },
        levels: { value: levels },
        outline: { value: new THREE.Color(outline) },
        depthScale: { value: 1000 },
      },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `
        uniform sampler2D tColor, tDepth; uniform vec2 texel; uniform float levels, depthScale; uniform vec3 outline;
        varying vec2 vUv;
        float d(vec2 o) { return texture2D(tDepth, vUv + o * texel).x; }
        void main() {
          vec4 c = texture2D(tColor, vUv);
          float z = d(vec2(0.0));
          // Outline where depth breaks: the Laplacian is ~0 on any flat or sloped plane and
          // jumps at silhouettes. Only the far side of an edge gets ink, so lines stay one pixel.
          float n1 = d(vec2(1.0, 0.0)), n2 = d(vec2(-1.0, 0.0)), n3 = d(vec2(0.0, 1.0)), n4 = d(vec2(0.0, -1.0));
          float lap = (n1 + n2 + n3 + n4 - 4.0 * z) * depthScale;
          float edge = step(1.5, -lap); // metres, for an orthographic camera
          vec3 col = c.rgb;
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          // Posterize after the sRGB step, so the bands are even to the eye.
          gl_FragColor.rgb = floor(gl_FragColor.rgb * levels + 0.5) / levels;
          gl_FragColor.rgb = mix(gl_FragColor.rgb, outline, edge * 0.85);
        }`,
      depthTest: false, depthWrite: false,
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    this.quad.frustumCulled = false;
    this.scene = new THREE.Scene();
    this.scene.add(this.quad);
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  }
  setSize(w, h) {
    this.target.setSize(w, h);
    this.material.uniforms.texel.value.set(1 / w, 1 / h);
  }
  render(renderer, scene, camera) {
    this.material.uniforms.depthScale.value = camera.isOrthographicCamera ? camera.far - camera.near : 0;
    renderer.setRenderTarget(this.target);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.render(this.scene, this.camera);
  }
}
