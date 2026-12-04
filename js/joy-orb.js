// js/joy-orb.js
// Joy's ember orb, ported from her desktop shader (life-OS OrbShader.ts): a noise-displaced sphere with a warm
// glowing core, plus a soft halo so she reads against the dark site. State colors match the desktop orb.

import * as THREE from 'three';

const VERT = "\n\nvec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }\nvec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }\nvec4 permute(vec4 x) { return mod289(((x * 34.0) + 10.0) * x); }\nvec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }\n\nfloat snoise(vec3 v) {\n  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);\n  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);\n\n  vec3 i = floor(v + dot(v, C.yyy));\n  vec3 x0 = v - i + dot(i, C.xxx);\n\n  vec3 g = step(x0.yzx, x0.xyz);\n  vec3 l = 1.0 - g;\n  vec3 i1 = min(g.xyz, l.zxy);\n  vec3 i2 = max(g.xyz, l.zxy);\n\n  vec3 x1 = x0 - i1 + C.xxx;\n  vec3 x2 = x0 - i2 + C.yyy;\n  vec3 x3 = x0 - D.yyy;\n\n  i = mod289(i);\n  vec4 p = permute(permute(permute(\n    i.z + vec4(0.0, i1.z, i2.z, 1.0))\n    + i.y + vec4(0.0, i1.y, i2.y, 1.0))\n    + i.x + vec4(0.0, i1.x, i2.x, 1.0));\n\n  float n_ = 0.142857142857;\n  vec3 ns = n_ * D.wyz - D.xzx;\n\n  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);\n\n  vec4 x_ = floor(j * ns.z);\n  vec4 y_ = floor(j - 7.0 * x_);\n\n  vec4 x = x_ * ns.x + ns.yyyy;\n  vec4 y = y_ * ns.x + ns.yyyy;\n  vec4 h = 1.0 - abs(x) - abs(y);\n\n  vec4 b0 = vec4(x.xy, y.xy);\n  vec4 b1 = vec4(x.zw, y.zw);\n\n  vec4 s0 = floor(b0) * 2.0 + 1.0;\n  vec4 s1 = floor(b1) * 2.0 + 1.0;\n  vec4 sh = -step(h, vec4(0.0));\n\n  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;\n  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;\n\n  vec3 p0 = vec3(a0.xy, h.x);\n  vec3 p1 = vec3(a0.zw, h.y);\n  vec3 p2 = vec3(a1.xy, h.z);\n  vec3 p3 = vec3(a1.zw, h.w);\n\n  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));\n  p0 *= norm.x;\n  p1 *= norm.y;\n  p2 *= norm.z;\n  p3 *= norm.w;\n\n  vec4 m = max(0.5 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);\n  m = m * m;\n  return 105.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));\n}\n\n\nuniform float uTime;\nuniform float uNoiseFreq;\nuniform float uNoiseAmp;\nuniform float uAmplitude;\nuniform float uRotationSpeed;\n\nvarying vec3 vNormal;\nvarying vec3 vPosition;\n\nvoid main() {\n  vNormal = normal;\n\n  // Slow rotation around Y axis\n  float angle = uTime * uRotationSpeed;\n  mat3 rot = mat3(\n    cos(angle), 0.0, sin(angle),\n    0.0,        1.0, 0.0,\n    -sin(angle), 0.0, cos(angle)\n  );\n  vec3 rotPos = rot * position;\n\n  // Organic displacement via simplex noise\n  float noise = snoise(rotPos * uNoiseFreq + uTime * 0.3) * uNoiseAmp;\n\n  // Audio reactivity: additional displacement scaled by amplitude\n  float audioDisplace = snoise(rotPos * 2.5 + uTime * 1.2) * uAmplitude * 0.08;\n\n  vec3 pos = rotPos + normal * (noise + audioDisplace);\n  vPosition = pos;\n\n  gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);\n}\n";
const FRAG = "\n\nvec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }\nvec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }\nvec4 permute(vec4 x) { return mod289(((x * 34.0) + 10.0) * x); }\nvec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }\n\nfloat snoise(vec3 v) {\n  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);\n  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);\n\n  vec3 i = floor(v + dot(v, C.yyy));\n  vec3 x0 = v - i + dot(i, C.xxx);\n\n  vec3 g = step(x0.yzx, x0.xyz);\n  vec3 l = 1.0 - g;\n  vec3 i1 = min(g.xyz, l.zxy);\n  vec3 i2 = max(g.xyz, l.zxy);\n\n  vec3 x1 = x0 - i1 + C.xxx;\n  vec3 x2 = x0 - i2 + C.yyy;\n  vec3 x3 = x0 - D.yyy;\n\n  i = mod289(i);\n  vec4 p = permute(permute(permute(\n    i.z + vec4(0.0, i1.z, i2.z, 1.0))\n    + i.y + vec4(0.0, i1.y, i2.y, 1.0))\n    + i.x + vec4(0.0, i1.x, i2.x, 1.0));\n\n  float n_ = 0.142857142857;\n  vec3 ns = n_ * D.wyz - D.xzx;\n\n  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);\n\n  vec4 x_ = floor(j * ns.z);\n  vec4 y_ = floor(j - 7.0 * x_);\n\n  vec4 x = x_ * ns.x + ns.yyyy;\n  vec4 y = y_ * ns.x + ns.yyyy;\n  vec4 h = 1.0 - abs(x) - abs(y);\n\n  vec4 b0 = vec4(x.xy, y.xy);\n  vec4 b1 = vec4(x.zw, y.zw);\n\n  vec4 s0 = floor(b0) * 2.0 + 1.0;\n  vec4 s1 = floor(b1) * 2.0 + 1.0;\n  vec4 sh = -step(h, vec4(0.0));\n\n  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;\n  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;\n\n  vec3 p0 = vec3(a0.xy, h.x);\n  vec3 p1 = vec3(a0.zw, h.y);\n  vec3 p2 = vec3(a1.xy, h.z);\n  vec3 p3 = vec3(a1.zw, h.w);\n\n  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));\n  p0 *= norm.x;\n  p1 *= norm.y;\n  p2 *= norm.z;\n  p3 *= norm.w;\n\n  vec4 m = max(0.5 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);\n  m = m * m;\n  return 105.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));\n}\n\n\nuniform vec3 uColorA;\nuniform vec3 uColorB;\nuniform float uEmission;\nuniform float uTime;\nuniform float uAmplitude;\nuniform vec3 uEmotion; // v1.1 stub\n\nvarying vec3 vNormal;\nvarying vec3 vPosition;\n\nvoid main() {\n  vec3 viewDir = normalize(cameraPosition - vPosition);\n  float rim = 1.0 - max(dot(viewDir, vNormal), 0.0);\n  rim = pow(rim, 2.5);\n\n  // Internal glow (warmer at center, ember at rim)\n  float glow = snoise(vPosition * 1.8 + uTime * 0.2) * 0.5 + 0.5;\n  vec3 color = mix(uColorA, uColorB, glow + rim * 0.4);\n\n  // Dark areas fall to deep saturated maroon, not black\n  color = max(color, vec3(0.15, 0.04, 0.02));\n\n  // Specular highlight from above-right, tinted uColorB\n  vec3 lightDir = normalize(vec3(0.4, 0.7, 0.5));\n  vec3 reflectDir = reflect(-lightDir, vNormal);\n  float spec = pow(max(dot(viewDir, reflectDir), 0.0), 16.0);\n  color += uColorB * spec * 0.3;\n\n  // Emission\n  color += uColorB * uEmission * (1.0 + uAmplitude * 0.5);\n\n  // Interior glow hotspot \u2014 bright warm core that pulses with audio\n  float coreDistance = length(vPosition);\n  float core = 1.0 - smoothstep(0.0, 0.7, coreDistance);\n  core = pow(core, 2.5);\n  vec3 coreColor = mix(uColorB, vec3(1.0, 0.6, 0.3), 0.6);\n  color += coreColor * core * (0.5 + uAmplitude * 3.6);\n\n  // Chromatic rim \u2014 subtle red-out / green-blue-in shift at edge\n  float chromatic = smoothstep(0.6, 0.8, rim);\n  color.r *= mix(1.0, 1.15, chromatic);\n  color.gb *= mix(1.0, 0.92, chromatic);\n\n  float alpha = 0.92 + rim * 0.08;\n\n  gl_FragColor = vec4(color, alpha);\n}\n";

const hex = (h) => new THREE.Color(h);
// Based on the desktop ORB_STATE_CONFIGS, tuned for the web: brighter at rest so Joy stays visible while she wanders
// over a dark page, and gentler surface noise because the web orb is small and has no glass shell around it.
const STATES = {
    dormant: { a: hex('#6a120e'), b: hex('#d23a24'), scale: 0.88, rot: 0.06, freq: 0.8, amp: 0.07, emission: 0.26, halo: 0.6 },
    ambient: { a: hex('#7a1410'), b: hex('#e0402a'), scale: 0.90, rot: 0.08, freq: 0.8, amp: 0.08, emission: 0.3, halo: 0.7 },
    connecting: { a: hex('#6c1010'), b: hex('#c42820'), scale: 0.90, rot: 0.15, freq: 1.2, amp: 0.1, emission: 0.24, halo: 0.75 },
    listening: { a: hex('#a01818'), b: hex('#ff4a2c'), scale: 0.94, rot: 0.20, freq: 1.3, amp: 0.11, emission: 0.36, halo: 0.95 },
    thinking: { a: hex('#7c1414'), b: hex('#c82a1c'), scale: 0.88, rot: 0.06, freq: 1.0, amp: 0.12, emission: 0.24, halo: 0.75 },
    speaking: { a: hex('#e02818'), b: hex('#ff5530'), scale: 0.95, rot: 0.30, freq: 1.5, amp: 0.13, emission: 0.5, halo: 1.0 },
    error: { a: hex('#2a0808'), b: hex('#5c1010'), scale: 0.80, rot: 0.02, freq: 0.4, amp: 0.03, emission: 0.04, halo: 0.3 },
};

let haloTexture = null;
function getHaloTexture() {
    if (haloTexture) return haloTexture;
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, 'rgba(255,120,60,0.9)');
    grad.addColorStop(0.25, 'rgba(255,70,30,0.45)');
    grad.addColorStop(0.6, 'rgba(200,30,20,0.12)');
    grad.addColorStop(1, 'rgba(120,10,10,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    haloTexture = new THREE.CanvasTexture(c);
    return haloTexture;
}

/**
 * Creates one orb. `radius` is in the units of the scene it goes into.
 * Returns { group, hit, setState(state, level), update(dt), dispose() }.
 */
export function createOrb(radius = 1, { depthTest = true } = {}) {
    const uniforms = {
        uTime: { value: Math.random() * 100 },
        uNoiseFreq: { value: 0.8 },
        uNoiseAmp: { value: 0.09 },
        uAmplitude: { value: 0 },
        uRotationSpeed: { value: 0.08 },
        uColorA: { value: STATES.ambient.a.clone() },
        uColorB: { value: STATES.ambient.b.clone() },
        uEmission: { value: 0.14 },
        uEmotion: { value: new THREE.Vector3() },
    };
    const material = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms, transparent: true, depthTest });
    const sphere = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), material);
    const haloMat = new THREE.SpriteMaterial({ map: getHaloTexture(), transparent: true, depthWrite: false, depthTest, blending: THREE.AdditiveBlending });
    const halo = new THREE.Sprite(haloMat);
    halo.scale.setScalar(5.2);
    const inner = new THREE.Group();
    inner.add(halo, sphere);
    inner.scale.setScalar(radius);
    const group = new THREE.Group();
    group.add(inner);
    // A larger invisible sphere makes the orb easy to tap
    const hit = new THREE.Mesh(new THREE.SphereGeometry(radius * 2.6, 12, 8), new THREE.MeshBasicMaterial({ visible: false }));
    group.add(hit);

    let target = STATES.ambient, level = 0, haloLevel = target.halo, scale = target.scale, visibility = 1, wantVisible = 1;
    return {
        group,
        hit,
        setState(state, lvl = 0) { target = STATES[state] || STATES.ambient; level = lvl; },
        setVisible(v) { wantVisible = v ? 1 : 0; },
        get visibility() { return visibility; },
        update(dt) {
            const k = Math.min(1, dt * 4);
            uniforms.uTime.value += dt;
            uniforms.uColorA.value.lerp(target.a, k);
            uniforms.uColorB.value.lerp(target.b, k);
            uniforms.uNoiseFreq.value += (target.freq - uniforms.uNoiseFreq.value) * k;
            uniforms.uNoiseAmp.value += (target.amp - uniforms.uNoiseAmp.value) * k;
            uniforms.uRotationSpeed.value += (target.rot - uniforms.uRotationSpeed.value) * k;
            uniforms.uEmission.value += (target.emission - uniforms.uEmission.value) * k;
            uniforms.uAmplitude.value += (level - uniforms.uAmplitude.value) * Math.min(1, dt * 12);
            haloLevel += (target.halo * (1 + level * 0.6) - haloLevel) * k;
            scale += (target.scale * (1 + level * 0.08) - scale) * k;
            visibility += (wantVisible - visibility) * Math.min(1, dt * 3);
            sphere.scale.setScalar(scale * Math.max(0.001, visibility));
            haloMat.opacity = haloLevel * visibility;
            sphere.visible = halo.visible = visibility > 0.01;
        },
        dispose() {
            sphere.geometry.dispose();
            material.dispose();
            haloMat.dispose();
            hit.geometry.dispose();
            hit.material.dispose();
        },
    };
}
