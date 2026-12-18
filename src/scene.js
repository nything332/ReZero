// ============ Scène : rendu, lumières, ciel, post-traitement ============
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { SUN_DIR, IS_MOBILE } from './utils.js';

export { SUN_DIR };
export const FOG_COLOR = new THREE.Color(0xe8b98d);
export const FOG_DENSITY = 0.0062;

// ---------- Ciel procédural (gradient + soleil + nuages fbm) ----------
const SkyShader = {
  uniforms: {
    uSunDir: { value: SUN_DIR.clone() },
    uTime: { value: 0 },
    uFog: { value: FOG_COLOR.clone() },
  },
  vertexShader: /* glsl */ `
    varying vec3 vDir;
    void main() {
      vDir = position;
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * mv;
      gl_Position.z = gl_Position.w; // toujours au fond
    }
  `,
  fragmentShader: /* glsl */ `
    uniform vec3 uSunDir;
    uniform float uTime;
    uniform vec3 uFog;
    varying vec3 vDir;

    float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float vnoise(vec2 p){
      vec2 i = floor(p), f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1.0,0.0)), u.x),
                 mix(hash(i + vec2(0.0,1.0)), hash(i + vec2(1.0,1.0)), u.x), u.y);
    }
    float fbm(vec2 p){
      float v = 0.0, a = 0.5;
      for (int i = 0; i < 5; i++){ v += a * vnoise(p); p *= 2.03; a *= 0.5; }
      return v;
    }

    void main() {
      vec3 d = normalize(vDir);
      float y = d.y;

      // Gradient : zénith bleu profond → horizon doré
      vec3 zenith  = vec3(0.10, 0.26, 0.62);
      vec3 horizon = vec3(0.99, 0.72, 0.46);
      vec3 col = mix(horizon, zenith, pow(clamp(y, 0.0, 1.0), 0.52));
      col = mix(col, vec3(0.36, 0.31, 0.30), smoothstep(0.03, -0.18, y)); // sous l'horizon

      // Soleil
      float s = max(dot(d, uSunDir), 0.0);
      col += vec3(1.0, 0.72, 0.42) * pow(s, 10.0) * 0.5;                 // halo
      col += vec3(1.0, 0.88, 0.66) * pow(s, 260.0) * 1.6;                // couronne
      col += vec3(1.0, 0.97, 0.9) * smoothstep(0.9992, 0.9997, s) * 6.0; // disque HDR

      // Nuages
      if (y > 0.02) {
        vec2 uv = d.xz / (y + 0.18);
        uv = uv * 0.075 + vec2(uTime * 0.0045, uTime * 0.0018);
        float n = fbm(uv);
        float n2 = fbm(uv * 2.7 + 13.1);
        float cloud = smoothstep(0.52, 0.78, n * 0.72 + n2 * 0.38);
        cloud *= smoothstep(0.02, 0.16, y);
        vec3 cloudLit = mix(vec3(0.78, 0.74, 0.78), vec3(1.05, 0.92, 0.8), pow(s, 2.0));
        cloudLit = mix(cloudLit, vec3(1.15, 0.85, 0.62), pow(s, 6.0) * 0.7);
        col = mix(col, cloudLit, cloud * 0.85);
      }

      // Légère brume dorée en bas
      col = mix(col, uFog * 1.05, smoothstep(0.25, 0.0, y) * 0.55);

      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

// ---------- Vignette + grain + grade final ----------
const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uHurt: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uHurt;
    varying vec2 vUv;

    float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

    void main() {
      vec3 col = texture2D(tDiffuse, vUv).rgb;

      // Légère courbe : hautes lumières chaudes, ombres violines (mood Re:Zero)
      float lum = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(col, col * vec3(1.05, 0.99, 1.04), smoothstep(0.5, 1.0, lum));
      col += vec3(0.035, 0.018, 0.06) * (1.0 - smoothstep(0.0, 0.45, lum)) * 0.8;

      // Vignette
      vec2 q = vUv - 0.5;
      float vig = smoothstep(0.95, 0.32, length(q) * 1.35);
      col *= mix(0.55, 1.0, vig);

      // Flash dégâts
      col = mix(col, col * vec3(1.0, 0.32, 0.38) + vec3(0.22, 0.0, 0.03), uHurt);

      // Grain
      float g = hash(vUv * vec2(1920.0, 1080.0) + fract(uTime) * 43.7) - 0.5;
      col += g * 0.028;

      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

export function createScene(container) {
  const maxPixelRatio = () => Math.min(window.devicePixelRatio || 1, IS_MOBILE ? 1.5 : 2);
  const renderer = new THREE.WebGLRenderer({
    antialias: false,
    powerPreference: 'high-performance',
    stencil: false,
  });
  renderer.setPixelRatio(maxPixelRatio());
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(FOG_COLOR.getHex(), FOG_DENSITY);

  const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 900);
  camera.position.set(0, 6, 12);

  // ---------- Lumières ----------
  const sun = new THREE.DirectionalLight(0xffd2a1, 3.0);
  sun.position.copy(SUN_DIR).multiplyScalar(160);
  sun.castShadow = true;
  const shadowRes = IS_MOBILE ? 1024 : 2048;
  sun.shadow.mapSize.set(shadowRes, shadowRes);
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 420;
  const S = 95;
  sun.shadow.camera.left = -S;
  sun.shadow.camera.right = S;
  sun.shadow.camera.top = S;
  sun.shadow.camera.bottom = -S;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  scene.add(sun);
  scene.add(sun.target);

  const hemi = new THREE.HemisphereLight(0x9fc0ff, 0x4c6440, 0.85);
  scene.add(hemi);

  // Contre-jour froid (ombre du modèle lisible)
  const rim = new THREE.DirectionalLight(0x86a8ff, 0.7);
  rim.position.set(-SUN_DIR.x * 100, 60, -SUN_DIR.z * 100);
  scene.add(rim);

  // ---------- Ciel ----------
  const skyMat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.clone(SkyShader.uniforms),
    vertexShader: SkyShader.vertexShader,
    fragmentShader: SkyShader.fragmentShader,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(700, 40, 24), skyMat);
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  scene.add(sky);

  // ---------- Post-traitement ----------
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  const rt = new THREE.WebGLRenderTarget(size.x, size.y, {
    type: THREE.HalfFloatType,
    samples: IS_MOBILE ? 2 : 4, // MSAA WebGL2
  });
  const composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));

  const bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.52, 0.75, 0.82);
  composer.addPass(bloom);

  composer.addPass(new OutputPass());

  const grade = new ShaderPass(GradeShader);
  composer.addPass(grade);

  let hurt = 0;

  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(maxPixelRatio());
    renderer.setSize(w, h);
    composer.setSize(w, h);
    bloom.setSize(w, h);
  }
  window.addEventListener('resize', resize);

  return {
    renderer,
    scene,
    camera,
    composer,
    sun,
    hemi,
    skyMat,
    /** Appliqué chaque frame : suit le joueur pour les ombres + uniforms. */
    updateEnvironment(playerPos, time, dt) {
      sun.position.copy(playerPos).addScaledVector(SUN_DIR, 170);
      sun.target.position.copy(playerPos);
      sun.target.updateMatrixWorld();
      skyMat.uniforms.uTime.value = time;
      sky.position.copy(camera.position); // le ciel suit la caméra
      grade.uniforms.uTime.value = time;
      if (hurt > 0) hurt = Math.max(0, hurt - dt * 2.2);
      grade.uniforms.uHurt.value = hurt;
    },
    flashHurt() { hurt = 1; },
    render(dt) {
      composer.render(dt);
    },
    resize,
  };
}
