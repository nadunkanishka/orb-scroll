import * as THREE from 'three';

// Liberny brand guide colours.
const PURPLE = 0x753bbd;
const WHITE = 0xd9d9d6;
const BLACK = 0x101820;
// The orb shader writes screen colours directly, so it needs the raw sRGB channels.
const glsl = hex => `vec3(${[16, 8, 0].map(shift => (((hex >> shift) & 255) / 255).toFixed(4)).join(', ')})`;
const mix = (from, to, amount) => new THREE.Color(from).lerp(new THREE.Color(to), amount);

// Builds the scene on the given canvas and returns a function that tears it all down.
export function createScene(canvas, isLight = false) {
  const events = new AbortController();
  const { signal } = events;

  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ORB_Y = 1.2;
  const NEAR_Z = 3;   // camera sits at z 4.5, so this takes the distance from 4.5 to 1.5

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));

  const scene = new THREE.Scene();
  const background = isLight ? WHITE : BLACK;
  scene.background = new THREE.Color(background);
  scene.fog = new THREE.Fog(background, 3, 8);

  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
  camera.position.set(0, ORB_Y, 4.5);

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  addEventListener('resize', resize, { signal });
  resize();

  /* ---------- solid orb: liquid colour bands + white rim ---------- */
  const orbUniforms = {
    uTime: { value: 0 }, uOpacity: { value: 1 }, uLight: { value: isLight },
  };
  const vertexShader = /* glsl */`
    varying vec3 vPos;
    varying vec3 vNormal;
    varying vec3 vView;
    void main() {
      vPos = position;
      vNormal = normalize(normalMatrix * normal);
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      vView = normalize(-mv.xyz);
      gl_Position = projectionMatrix * mv;
    }`;
  const fragmentShader = /* glsl */`
    uniform float uTime;
    uniform float uOpacity;
    uniform float uDim;
    uniform bool uLight;
    varying vec3 vPos;
    varying vec3 vNormal;
    varying vec3 vView;
    void main() {
      vec3 p = vPos * 1.6;
      for (int i = 1; i < 5; i++) {
        float f = float(i);
        p += 0.55 / f * sin(f * 1.4 * p.yzx + uTime * 0.6 + f);
      }
      float band = sin(p.x * 3.5 + p.y * 7.0);
      vec3 col = ${glsl(WHITE)};
      col = mix(col, ${glsl(PURPLE)}, smoothstep(0.35, 0.95, band));
      col = mix(col, ${glsl(PURPLE)}, smoothstep(0.45, 0.98, -band) * 0.55);
      col = mix(col, ${glsl(BLACK)}, smoothstep(0.8, 1.0, sin(p.z * 3.0)) * 0.7);
      col *= 0.45 + 0.55 * smoothstep(-1.0, 0.7, vPos.y);
      float rim = 1.0 - clamp(dot(vNormal, vView), 0.0, 1.0);
      // A white rim vanishes on a pale page, so the light theme uses a violet edge.
      if (uLight) col = mix(col, ${glsl(PURPLE)}, pow(rim, 3.0) * 0.85);
      else col += pow(rim, 3.0) * ${glsl(WHITE)};
      gl_FragColor = vec4(min(col, 1.0) * uDim, uOpacity);
    }`;

  const orbGeometry = new THREE.SphereGeometry(1, 64, 64);
  function makeOrb(dim) {
    return new THREE.Mesh(orbGeometry, new THREE.ShaderMaterial({
      uniforms: { ...orbUniforms, uDim: { value: dim } },
      vertexShader, fragmentShader, transparent: true, depthWrite: false,
    }));
  }
  const orb = makeOrb(1);
  orb.renderOrder = 2;
  orb.material.depthTest = false;

  /* ---------- dot sphere: latitude rings + loose outer shell ---------- */
  function dotGeometry() {
    const position = [], color = [];
    const add = (x, y, z) => {
      position.push(x, y, z);
      const [pale, deep] = (isLight ? [BLACK, PURPLE] : [WHITE, PURPLE]).map(hex => new THREE.Color(hex).toArray());
      color.push(...(Math.random() < 0.3 ? pale : deep));
    };
    for (let ring = 1; ring < 160; ring++) {
      const lat = Math.acos((ring - 80) / 80);
      const count = 16 * (85 - Math.abs(ring - 80));
      for (let i = 0; i < count; i++) {
        const lon = (i / count) * Math.PI * 2;
        add(Math.sin(lon) * Math.sin(lat), Math.cos(lat), Math.cos(lon) * Math.sin(lat));
      }
    }
    const v = new THREE.Vector3();
    for (let i = 0; i < 10000; i++) {
      v.randomDirection().multiplyScalar(0.9 + Math.random() * 0.2);
      add(v.x, v.y, v.z);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
    return g;
  }
  function softDot() {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const ctx = c.getContext('2d');
    const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, '#fff');
    grad.addColorStop(0.5, 'rgba(255,255,255,.8)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  }
  const dots = new THREE.Points(dotGeometry(), new THREE.PointsMaterial({
    color: 0xffffff, vertexColors: true, size: 0.011, map: softDot(),
    opacity: 0, transparent: true, depthTest: false, depthWrite: false, // Glow blending only shows on dark pages.
    blending: isLight ? THREE.NormalBlending : THREE.AdditiveBlending,
  }));
  // In the last stage each dot drifts to a random spot around the viewer and most drop out.
  const scatter = { value: 0 };
  dots.material.onBeforeCompile = shader => {
    shader.uniforms.uScatter = scatter;
    shader.vertexShader = `uniform float uScatter;
      varying float vQuiet;
      ${shader.vertexShader}`
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      vec4 chance = fract(sin(vec4(
        dot(position, vec3(12.99, 78.23, 37.72)), dot(position, vec3(39.35, 11.14, 83.16)),
        dot(position, vec3(73.16, 52.24, 9.15)), dot(position, vec3(27.17, 61.73, 45.32)))) * 43758.5453);
      vec3 loose = normalize(chance.xyz - 0.5) * (0.8 + 1.7 * chance.w);
      transformed = mix(transformed, loose, uScatter);`)
      .replace('#include <fog_vertex>', `#include <fog_vertex>
      if (fract(chance.x * 17.0 + chance.w) > mix(1.0, 0.07, uScatter)) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      // Background dots stay faint in the middle of the screen, where the text goes.
      float fromMiddle = length(gl_Position.xy / gl_Position.w * vec2(1.0, 1.2));
      vQuiet = mix(1.0, mix(0.3, 1.0, smoothstep(0.3, 0.95, fromMiddle)), uScatter);`);
    shader.fragmentShader = `varying float vQuiet;
      ${shader.fragmentShader}`.replace('#include <color_fragment>', `#include <color_fragment>
      diffuseColor.a *= vQuiet;`);
  };
  dots.renderOrder = 3;
  dots.visible = false;

  const spheres = new THREE.Group();
  spheres.position.y = ORB_Y;
  spheres.add(orb, dots);
  scene.add(spheres);

  /* ---------- floor: rough dark rock with a faked orb reflection ---------- */
  const floor = new THREE.Group();
  const rockGeometry = new THREE.PlaneGeometry(24, 14, 200, 120);
  const verts = rockGeometry.attributes.position;
  for (let i = 0; i < verts.count; i++) {
    const x = verts.getX(i), y = verts.getY(i);
    const h = Math.sin(x * 2.1 + Math.sin(y * 1.7) * 2) * Math.cos(y * 2.6 + x * 0.8)
            + 0.5 * Math.sin(x * 5.3 - y * 4.1) + 0.2 * Math.sin(x * 13 + y * 11);
    verts.setZ(i, h * 0.07);
  }
  rockGeometry.computeVertexNormals();
  const rocks = new THREE.Mesh(rockGeometry, new THREE.MeshStandardMaterial({
    color: isLight ? mix(WHITE, PURPLE, 0.18) : mix(BLACK, PURPLE, 0.35), roughness: 0.55, metalness: isLight ? 0 : 0.3, flatShading: false,
    transparent: true, opacity: 0.82,
  }));
  rocks.rotation.x = -Math.PI / 2;
  rocks.position.y = -0.25;
  rocks.renderOrder = 1;
  const reflection = makeOrb(isLight ? 1 : 0.6);
  reflection.scale.y = -1;
  reflection.material.side = THREE.DoubleSide;
  reflection.position.y = -ORB_Y - 0.5;
  reflection.renderOrder = 0;
  floor.add(rocks, reflection);
  scene.add(floor);

  const light = new THREE.PointLight(WHITE, isLight ? 3 : 8, 12, 1.5);
  light.position.set(0, ORB_Y, 0.3);
  scene.add(light, new THREE.AmbientLight(0xffffff, isLight ? 1.8 : 0.3));

  /* ---------- the transition, driven by scroll ---------- */
  const ease = t => t * t * (3 - 2 * t);
  const clamp01 = t => Math.min(1, Math.max(0, t));

  // p runs 0..4: 0 = orb, 1 = dots on the right, 2 = dots on the left, 3 = inside the dots, 4 = footer.
  function pose(p) {
    const a = ease(clamp01(p));       // orb -> dots
    const b = ease(clamp01(p - 1));   // right -> left
    const c = ease(clamp01(p - 2));   // left -> centre, then inside
    orbUniforms.uOpacity.value = 1 - a;
    orb.visible = floor.visible = a < 0.999;
    floor.position.y = -4 * a;
    // At c = 1 the sphere's centre sits on the camera, so the dots surround the viewer.
    orb.position.z = dots.position.z = THREE.MathUtils.lerp(NEAR_Z * a - 0.3 * Math.sin(Math.PI * b), camera.position.z, c);
    scatter.value = c;
    dots.material.size = 0.011 * (1 + 1.4 * c);   // keeps the surrounding dots visible
    // Dimmer as a background, and on phones where text has to sit on top of the sphere.
    const quiet = (1 - 0.45 * c) * (canvas.clientWidth < 760 ? 0.5 : 1);
    dots.material.opacity = (isLight ? 1 : 0.9) * a * quiet;
    dots.visible = a > 0.001;
    dots.rotation.x = -a + 2 * b;
    // Slide the view, not the canvas element, so the floor never shows a cut edge.
    const w = canvas.clientWidth, h = canvas.clientHeight;
    camera.setViewOffset(w, h, (b - 0.5 * a) * (1 - c) * w, 0, w, h);

    // The footer uses the same easing and glide as every other step.
    const rise = ease(clamp01(p - 3));
    footer.style.transform = `translateY(${(1 - rise) * 100}%)`;
    footer.style.visibility = rise > 0.001 ? 'visible' : 'hidden';
    // Rounded while sliding, square once it arrives so the corners fill the screen.
    footer.firstElementChild.style.borderRadius = `${24 * (1 - rise)}px ${24 * (1 - rise)}px 0 0`;

    // Its content starts higher up and faded, then settles as more of its place comes on screen.
    const place = (1 - rise) * footer.offsetHeight + cta.offsetTop;
    const shown = reduced ? 1 : clamp01((footer.offsetHeight - place) / Math.max(1, cta.offsetHeight));
    cta.style.transform = `translate3d(0, ${-0.9 * cta.offsetHeight * (1 - shown)}px, 0)`;
    cta.style.opacity = shown;
  }

  const track = document.getElementById('track');
  const footer = document.getElementById('footer');
  const cta = footer.querySelector('.footer-cta');
  const scrollProgress = () => 4 * clamp01(scrollY / Math.max(1, track.offsetHeight - innerHeight));
  let progress = scrollProgress();

  /* ---------- render loop ---------- */
  const target = new THREE.Vector3();
  const clock = new THREE.Clock();
  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.1);
    orbUniforms.uTime.value += dt;
    dots.rotation.y = 0.05 * clock.elapsedTime;

    // Glide toward the scroll position so wheel steps do not look jumpy.
    progress = reduced ? scrollProgress() : THREE.MathUtils.damp(progress, scrollProgress(), 6, dt);
    pose(progress);

    // Narrow screens sit the camera a little lower.
    target.set(0, innerWidth < 600 ? 0.95 : ORB_Y, 4.5);
    camera.position.lerp(target, 1 - Math.pow(0.97, dt * 60));
    camera.lookAt(0, ORB_Y, 0);

    renderer.render(scene, camera);
  });

  return () => {
    events.abort();
    renderer.setAnimationLoop(null);
    scene.traverse(object => {
      object.geometry?.dispose();
      object.material?.map?.dispose();
      object.material?.dispose();
    });
    renderer.dispose();
  };
}
