// js/joyband-viewer.js
// Interactive 3D view of JoyBand on its project page:
// Assembled / X-ray / Exploded modes, drag to rotate, click a part to see what it does.
// The model is models/joyband/joyband.glb, exported from Fusion; part names come from the CAD.

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

// Finishes by Fusion material name (the file only stores flat colors)
const FINISH = {
    Joy_black_LSR: { color: '#1d1d21', roughness: 0.78, metalness: 0, sheen: 0.4 },
    // Strap and housings default to matte, soft-touch finishes; "gloss" holds the polished alternative
    Joy_black_Accent: { color: '#0f0f11', roughness: 0.86, metalness: 0, sheen: 0.25, gloss: { color: '#0b0b0d', roughness: 0.35, sheen: 0, clearcoat: 0.6 } },
    Joy_black_PC: { color: '#141416', roughness: 0.45, metalness: 0 },
    'Plastic_-_Glossy_(Green)': { color: '#3f8f45', roughness: 0.3, metalness: 0 },
    'Stainless_Steel_-_Satin': { color: '#c9ccd1', roughness: 0.35, metalness: 1 },
    'Aluminum_-_Satin': { color: '#e8eaee', roughness: 0.4, metalness: 1 },
    'Gold_-_Polished': { color: '#f2d27a', roughness: 0.15, metalness: 1 },
    'Gold_-_Polished_1': { color: '#f2d27a', roughness: 0.15, metalness: 1 },
    'Steel_-_Satin': { color: '#a3a6ab', roughness: 0.4, metalness: 1 },
    'Silicone_(White)': { color: '#b3ac9f', roughness: 0.88, metalness: 0, sheen: 0.12, gloss: { roughness: 0.5, sheen: 0, clearcoat: 0.35 } },
    'Plastic_-_Matte_(Gray)': { color: '#9c9c9f', roughness: 0.7, metalness: 0 },
    Silicone_Rose: { color: '#e39aab', roughness: 0.88, metalness: 0, sheen: 0.15, gloss: { roughness: 0.45, sheen: 0, clearcoat: 0.4 } },
    Silicone_Burgundy: { color: '#5c1824', roughness: 0.86, metalness: 0, sheen: 0.25, gloss: { roughness: 0.35, sheen: 0, clearcoat: 0.6 } },
    PA12_Cream: { color: '#e6ddcf', roughness: 0.75, metalness: 0, gloss: { roughness: 0.4 } },
    JoyBand_PC_Stealth: { color: '#2a2a2f', roughness: 0.82, metalness: 0, gloss: { roughness: 0.5 } },
    JoyBand_FKM_Stealth: { color: '#2a2a2f', roughness: 0.88, metalness: 0, sheen: 0.25, gloss: { roughness: 0.6, sheen: 0.1 } },
    JoyBand_Diffuser_Frosted: { color: '#f4eee6', roughness: 0.6, metalness: 0 },
    JoyBand_LED_Red: { color: '#c4352a', roughness: 0.35, metalness: 0, glow: '#ff3b24', glowLevel: 0.8 },
    JoyBand_LED_Amber: { color: '#ff9628', roughness: 0.35, metalness: 0, glow: '#ff9628', glowLevel: 0.8 },
    FR4: { color: '#44776a', roughness: 0.6, metalness: 0 },
    Joy_black_Clasp: { color: '#0e0e10', roughness: 0.4, metalness: 0 },
    'Coating_-_Black_Oxide': { color: '#2b2b2e', roughness: 0.5, metalness: 0.9 }
};

// The orb is frosted polycarbonate lit from below; on the page it breathes with Joy's ember color
const ORB_FINISH = { color: '#d9a88e', roughness: 0.5, metalness: 0, clearcoat: 0.4, glow: '#ff3a0e', glowLevel: 1.0, breathe: true };

// Logo inks and the zirconia bezel are non-metallic by design (nothing metal near the antenna),
// so the colorways use ink and ceramic finishes rather than polished metal
const COLORWAY_FINISH = {
    Ink_Bronze: { color: '#c9a46a', roughness: 0.8, metalness: 0, gloss: { roughness: 0.45, clearcoat: 0.3 } },
    Ink_Charcoal: { color: '#2a2a2f', roughness: 0.85, metalness: 0, gloss: { roughness: 0.5, clearcoat: 0.3 } },
    Ink_Red: { color: '#c4352a', roughness: 0.8, metalness: 0, gloss: { roughness: 0.45, clearcoat: 0.3 } },
    Ink_Cream: { color: '#efe8dc', roughness: 0.8, metalness: 0, gloss: { roughness: 0.45, clearcoat: 0.3 } },
    Ink_Gold: { color: '#d4b06e', roughness: 0.8, metalness: 0, gloss: { roughness: 0.45, clearcoat: 0.3 } },
    // Bezels are satin ceramic: a soft sheen that frames the orb without competing with it
    Ceramic_Bronze: { color: '#4a3c28', roughness: 0.45, metalness: 0, clearcoat: 0.3, gloss: { roughness: 0.22, clearcoat: 1 } },
    Ceramic_Gray: { color: '#9c9c9f', roughness: 0.45, metalness: 0, clearcoat: 0.3, gloss: { roughness: 0.22, clearcoat: 1 } },
    Ceramic_Black: { color: '#101012', roughness: 0.45, metalness: 0, clearcoat: 0.3, gloss: { roughness: 0.22, clearcoat: 1 } },
    Ceramic_Cream: { color: '#d9d0c2', roughness: 0.45, metalness: 0, clearcoat: 0.3, gloss: { roughness: 0.22, clearcoat: 1 } },
    Ceramic_Gold: { color: '#8c6d3a', roughness: 0.45, metalness: 0, clearcoat: 0.3, gloss: { roughness: 0.22, clearcoat: 1 } }
};

// Colorways only change the parts you see: strap, keeper loop, clasp stud, logo ink, bezel and the antenna jumper.
// Every colorway lists every one of those parts, so switching never leaves a part from the previous colorway behind.
const BASE_PARTS = { Keeper_Loop_FKM: 'JoyBand_FKM_Stealth', Clasp_Stud_PA12: 'JoyBand_PC_Stealth', Antenna_Feed_Jumper: 'JoyBand_FKM_Stealth' };
export const COLORWAYS = [
    { id: 'stealth', label: 'Stealth', swatch: ['#0b0b0d', '#c9a46a'],
        parts: { ...BASE_PARTS, LSR_Band_Body: 'Joy_black_Accent', Brand_Lockup_Ink: 'Ink_Bronze', Bezel_Zirconia: 'Ceramic_Bronze' } },
    { id: 'bone', label: 'Bone', swatch: ['#d9d3c7', '#2a2a2f'],
        parts: { ...BASE_PARTS, LSR_Band_Body: 'Silicone_(White)', Brand_Lockup_Ink: 'Ink_Charcoal', Bezel_Zirconia: 'Ceramic_Gray' } },
    { id: 'signal', label: 'Signal', swatch: ['#0b0b0d', '#c4352a'],
        parts: { ...BASE_PARTS, LSR_Band_Body: 'Joy_black_Accent', Brand_Lockup_Ink: 'Ink_Red', Bezel_Zirconia: 'Ceramic_Black', Antenna_Feed_Jumper: 'Steel_-_Satin' } },
    { id: 'rose', label: 'Rose', swatch: ['#e39aab', '#efe8dc'],
        parts: { ...BASE_PARTS, LSR_Band_Body: 'Silicone_Rose', Keeper_Loop_FKM: 'Silicone_Rose', Clasp_Stud_PA12: 'PA12_Cream', Brand_Lockup_Ink: 'Ink_Cream', Bezel_Zirconia: 'Ceramic_Cream' } },
    { id: 'burgundy', label: 'Burgundy', swatch: ['#5c1824', '#d4b06e'],
        parts: { ...BASE_PARTS, LSR_Band_Body: 'Silicone_Burgundy', Keeper_Loop_FKM: 'Silicone_Burgundy', Brand_Lockup_Ink: 'Ink_Gold', Bezel_Zirconia: 'Ceramic_Gold' } }
];
const finishFor = (name) => (name === 'ORB' ? ORB_FINISH : COLORWAY_FINISH[name] || FINISH[name] || {});

const SURFACES = [['matte', 'Matte'], ['gloss', 'Gloss']];

// What each CAD part is. "shell" parts turn see-through in X-ray and Exploded.
const PARTS = {
    LSR_Band_Body: { label: 'Strap', module: 'Band', shell: true, text: 'Liquid silicone rubber (LSR) strap that carries the three modules around the wrist.' },
    Brand_Lockup_Ink: { label: 'life-os mark', module: 'Band', shell: true, text: 'The life-os logo, debossed 0.25 mm into the strap and filled with a non-metallic ink so it never detunes the antenna.' },
    LSR_Orb_Seal_Boot: { label: 'Orb seal', module: 'CORE', shell: true, text: 'Silicone collar bonded to the orb’s flange. It is the water seal that lets the orb move as a button.' },
    Keeper_Loop_FKM: { label: 'Keeper loop', module: 'Clasp', shell: true, text: 'Fluoroelastomer (FKM) loop that holds the strap’s free end flat against the wrist.' },
    Clasp_Stud_PA12: { label: 'Clasp stud', module: 'Clasp', shell: true, text: 'Nylon (PA12) stud that presses through the strap to close the band, with no metal buckle.' },
    Orb_Frosted_PC: { label: 'The orb', module: 'CORE', text: 'Joy’s orb, in frosted polycarbonate on top of CORE. It is the only button: press it to talk to Joy. Two LEDs underneath let it glow with her state.' },
    Bezel_Zirconia: { label: 'Orb bezel', module: 'CORE', text: 'Zirconia ceramic ring, gently dished toward the orb. Ceramic keeps the cellular antenna free of metal.' },
    Diffuser_Frosted_PC: { label: 'Light diffuser', module: 'CORE', text: 'Frosted polycarbonate ring that spreads the LED light evenly through the orb.' },
    Orb_Flex_Pad_PI: { label: 'Orb flex pad', module: 'CORE', text: 'Polyimide flex pad on the module’s shield. It carries the button contact and both orb LEDs.' },
    LED_Red_0402: { label: 'Red LED', module: 'CORE', text: 'One of two LEDs that light the orb from below.' },
    LED_Amber_0402: { label: 'Amber LED', module: 'CORE', text: 'Mixes with the red LED to give the orb its warm ember glow.' },
    Res_LED_Red_0201: { label: 'LED resistor', module: 'CORE', text: 'Sets the current for the red LED.' },
    Res_LED_Amber_0201: { label: 'LED resistor', module: 'CORE', text: 'Sets the current for the amber LED.' },
    LRA_0832_Coin: { label: 'Haptic motor', module: 'Haptics', text: 'An 8 mm coin linear resonant actuator (LRA). Joy can tap your wrist instead of speaking, so a nudge never interrupts the room.' },
    DRV2605L_Haptic_Driver: { label: 'DRV2605L haptic driver', module: 'Haptics', text: 'Drives the haptic motor with crisp, distinct patterns, so different taps can mean different things.' },
    Antenna_Feed_Jog: { label: 'Antenna feed jog', module: 'Band', text: 'Short bend that routes the antenna feed around the orb.' },
    Tub_VOICE: { label: 'VOICE housing', module: 'VOICE', shell: true, text: 'Polycarbonate tub holding the speaker, amplifier and microphone.' },
    Tub_CORE: { label: 'CORE housing', module: 'CORE', shell: true, text: 'Polycarbonate tub holding the main board and the cellular module.' },
    Tub_ENERGY: { label: 'ENERGY housing', module: 'ENERGY', shell: true, text: 'Polycarbonate tub holding the battery, charging pads and magnets.' },
    PCB_CORE_06mm: { label: 'Main board', module: 'CORE', text: 'A 0.6 mm circuit board that carries the nRF9151.' },
    SiP_nRF9151: { label: 'nRF9151', module: 'CORE', text: 'Cellular (LTE-M / NB-IoT) and GNSS module. It connects straight to cell towers with no phone, and sleeps about 99% of the time until you tap.' },
    Flex_VOICE: { label: 'Voice flex circuit', module: 'VOICE', text: 'Flexible circuit that connects the audio parts.' },
    Speaker_8mm: { label: '8 mm speaker', module: 'VOICE', text: 'Plays Joy’s spoken replies directly from the wrist.' },
    Membrane_Speaker_ePTFE: { label: 'Speaker membrane', module: 'VOICE', text: 'ePTFE membrane that lets sound out and keeps water out.' },
    Amp_MAX98357A: { label: 'MAX98357A amplifier', module: 'VOICE', text: 'Digital audio amplifier that drives the speaker.' },
    Mic_PDM_MEMS: { label: 'MEMS microphone', module: 'VOICE', text: 'PDM digital microphone that picks up your voice.' },
    Mic_Gasket: { label: 'Microphone gasket', module: 'VOICE', text: 'Seals the microphone to its port.' },
    Membrane_Mic_ePTFE: { label: 'Microphone membrane', module: 'VOICE', text: 'ePTFE membrane that lets sound in and keeps water out.' },
    Snap_Dome_4mm: { label: '4 mm snap dome', module: 'CORE', text: 'Sits under the orb and gives each press a crisp click. A press wakes the nRF9151 through a hardware interrupt.' },
    Battery_LiPo_25x18x30_curved: { label: 'Curved LiPo battery', module: 'ENERGY', text: 'A 2.5 × 18 × 30 mm lithium-polymer cell, curved to follow the wrist.' },
    Flex_VOICE_CORE: { label: 'VOICE–CORE link', module: 'Band', text: 'Flexible circuit joining the VOICE and CORE modules through the strap.' },
    Flex_CORE_ENERGY: { label: 'CORE–ENERGY link', module: 'Band', text: 'Flexible circuit joining the CORE and ENERGY modules through the strap.' },
    Pogo_Pad_VBUS_Au: { label: 'Charging pad (power)', module: 'ENERGY', text: 'Flush gold pad for charging. The pads double as the programming and debug (SWD) interface, so there’s no USB-C port.' },
    Pogo_Pad_GND_Au: { label: 'Charging pad (ground)', module: 'ENERGY', text: 'Flush gold pad for charging and debugging.' },
    Magnet_1_NdFeB: { label: 'Alignment magnet', module: 'ENERGY', text: 'NdFeB magnet that snaps the charger onto the gold pads.' },
    Magnet_2_NdFeB: { label: 'Alignment magnet', module: 'ENERGY', text: 'NdFeB magnet that snaps the charger onto the gold pads.' },
    Antenna_Feed_Flex: { label: 'Antenna feed', module: 'Band', text: 'Connects the cellular module to the antenna.' },
    Antenna_Radiator_Flex: { label: 'Antenna', module: 'Band', text: 'Flexible cellular and GNSS antenna that runs along the strap.' },
    Antenna_Feed_Jumper: { label: 'Antenna jumper', module: 'Band', text: 'Short link in the antenna feed.' }
};

// three.js strips characters like "." from node names; match on letters and digits only
const key = (name) => String(name).replace(/[^A-Za-z0-9_]/g, '');

const MODES = [['assembled', 'Assembled'], ['xray', 'X-ray'], ['exploded', 'Exploded']];

// Copies a finish onto a material; the glow becomes the material's resting emissive.
// With the gloss surface, a finish's "gloss" values replace its matte ones.
function applyFinish(m, base, surface = 'matte') {
    const f = surface === 'gloss' && base.gloss ? { ...base, ...base.gloss } : base;
    m.color.set(f.color || '#888');
    m.roughness = f.roughness ?? 0.5;
    m.metalness = f.metalness ?? 0;
    m.sheen = f.sheen || 0;
    m.clearcoat = f.clearcoat || 0;
    m.userData.glow = f.glow ? new THREE.Color(f.glow).multiplyScalar(f.glowLevel ?? 1) : new THREE.Color(0);
    m.userData.breathe = !!f.breathe;
    m.emissive.copy(m.userData.glow);
}

// Parts that make up the orb; tapping any of them talks to Joy when the demo is on
const ORB_PARTS = new Set(['Orb_Frosted_PC', 'Bezel_Zirconia', 'Diffuser_Frosted_PC', 'LSR_Orb_Seal_Boot']);

// How bright the orb glows in each of Joy's states (level is live mic or voice loudness, 0..1)
function orbGlow(state, level, now) {
    switch (state) {
        case 'connecting': return 0.35 + 0.25 * Math.sin(now * 0.008);
        case 'listening': return 1.1 + 1.4 * level;
        case 'thinking': return 0.75 + 0.35 * Math.sin(now * 0.006);
        case 'speaking': return 0.95 + 1.8 * level;
        case 'ambient': return 0.95 + 0.1 * Math.sin(now * 0.002);
        default: return 0.7 + 0.3 * Math.sin(now * 0.0016); // dormant: slow breathing at rest
    }
}
const LISTENING_TINT = new THREE.Color('#ff7a1a');

export function mountJoyBand(host, { model, accent = '#7cf2d0', reduceMotion = false, colorway = 'stealth', surface = 'matte' } = {}) {
    host.innerHTML = `
        <div class="jb-stage">
            <canvas class="jb-canvas" aria-label="Interactive 3D model of JoyBand"></canvas>
            <div class="jb-modes" role="group" aria-label="View">
                ${MODES.map(([id, label], i) => `<button type="button" data-mode="${id}" aria-pressed="${i === 0}">${label}</button>`).join('')}
            </div>
            <div class="jb-colors" role="group" aria-label="Colorway">
                ${COLORWAYS.map((c) => `<button type="button" data-color="${c.id}" aria-pressed="${c.id === colorway}" title="${c.label}" aria-label="${c.label}">
                    <span class="jb-swatch" style="background:linear-gradient(135deg, ${c.swatch[0]} 0 55%, ${c.swatch[1]} 55% 100%)"></span><span class="jb-label">${c.label}</span></button>`).join('')}
            </div>
            <div class="jb-surface" role="group" aria-label="Finish">
                ${SURFACES.map(([id, label]) => `<button type="button" data-surface="${id}" aria-pressed="${id === surface}">${label}</button>`).join('')}
            </div>
            <p class="jb-hint">Drag to rotate · Scroll to zoom · Click a part</p>
            <div class="jb-info" aria-live="polite">
                <p class="jb-module"></p>
                <h4 class="jb-name">Loading model…</h4>
                <p class="jb-text"></p>
            </div>
        </div>`;
    const canvas = host.querySelector('.jb-canvas');
    const info = { module: host.querySelector('.jb-module'), name: host.querySelector('.jb-name'), text: host.querySelector('.jb-text') };

    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.2;

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    const keyLight = new THREE.DirectionalLight(0xffffff, 2.4);
    keyLight.position.set(4, 6, 5);
    scene.add(keyLight, new THREE.HemisphereLight(0xbfd4ff, 0x101014, 0.6));
    const rim = new THREE.DirectionalLight(0x99ccff, 1.2);
    rim.position.set(-5, 2, -4);
    scene.add(rim);
    const fill = new THREE.DirectionalLight(0xffe2c4, 0.7);
    fill.position.set(-3, 1, 6);
    scene.add(fill);

    const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 200);
    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.enablePan = false;
    controls.autoRotate = !reduceMotion;
    controls.autoRotateSpeed = 0.6;

    const parts = [];          // { mesh, info, shell, home, out, mats }
    let mode = 'assembled';
    let explode = 0;           // 0 = assembled, 1 = fully exploded
    let shellFade = 1;         // 1 = solid, low = see-through
    let selected = null;
    const highlight = new THREE.Color(accent);

    new GLTFLoader().load(model, (gltf) => {
        const root = gltf.scene;
        // Fusion's export lies upside down relative to the viewer; turn it so the orb and the mark read upright
        root.rotation.z = Math.PI;
        root.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(root);
        const center = box.getCenter(new THREE.Vector3());
        root.position.sub(center);
        scene.add(root);
        root.updateMatrixWorld(true);

        root.traverse((o) => {
            if (!o.isMesh) return;
            const id = PARTS[key(o.name)] ? key(o.name) : key(o.parent && o.parent.name);
            const p = PARTS[id] || { label: o.name, module: '', text: '' };
            const list = (Array.isArray(o.material) ? o.material : [o.material]).map((m) => {
                const mat = new THREE.MeshPhysicalMaterial({
                    sheenColor: new THREE.Color('#555'), side: THREE.DoubleSide, transparent: !!p.shell
                });
                mat.userData.finishKey = id === 'Orb_Frosted_PC' ? 'ORB' : m.name;
                applyFinish(mat, finishFor(mat.userData.finishKey), surface);
                return mat;
            });
            o.material = Array.isArray(o.material) ? list : list[0];
            const c = new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3());
            // Exploded: each internal part lifts above the band and eases outward.
            // The direction is worked out in the scene, then turned into the part's own frame.
            const out = new THREE.Vector3(c.x, 0, c.z).normalize().multiplyScalar(0.9).add(new THREE.Vector3(0, 2.2, 0))
                .applyQuaternion(o.parent.getWorldQuaternion(new THREE.Quaternion()).invert());
            parts.push({ id, mesh: o, info: p, shell: !!p.shell, home: o.position.clone(), out, mats: list });
        });
        setColorway(colorway);

        const size = box.getSize(new THREE.Vector3()).length();
        // Narrow (phone) viewers need the camera farther back to fit the whole band
        const aspect = canvas.clientWidth / Math.max(1, canvas.clientHeight);
        const far = aspect < 1 ? 1.1 / aspect : 1;
        // Start from the front-right, where both the orb and the life-os mark are in view
        camera.position.set(size * 0.7 * far, size * 0.5 * far, size * 0.85 * far);
        controls.target.set(0, 0, 0);
        controls.minDistance = size * 0.45;
        controls.maxDistance = size * 3.2;
        showInfo(null);
    }, undefined, () => { info.name.textContent = 'The 3D model could not load.'; });

    function showInfo(p) {
        if (!p) {
            info.module.textContent = 'JoyBand';
            info.name.textContent = 'Select a part';
            info.text.textContent = mode === 'assembled'
                ? 'Switch to X-ray or Exploded to see the electronics inside.'
                : 'Click any part to see what it is and what it does.';
            return;
        }
        info.module.textContent = p.module ? p.module + ' module' : '';
        info.name.textContent = p.label;
        info.text.textContent = p.text;
    }

    const glowOf = (part, m) => (part === selected
        ? highlight.clone().multiplyScalar(part.shell ? 0.18 : 0.5)
        : m.userData.glow);
    function select(part) {
        const prev = selected;
        selected = part;
        if (prev) prev.mats.forEach((m) => m.emissive.copy(glowOf(prev, m)));
        if (part) part.mats.forEach((m) => m.emissive.copy(glowOf(part, m)));
        showInfo(part && part.info);
    }

    // Swap the visible finishes for a colorway; everything inside stays the same
    let colorwayId = colorway;
    function setColorway(id) {
        const cw = COLORWAYS.find((c) => c.id === id) || COLORWAYS[0];
        colorwayId = cw.id;
        host.querySelectorAll('[data-color]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.color === cw.id)));
        parts.forEach((p) => {
            const name = cw.parts[p.id];
            if (!name) return;
            p.mats.forEach((m) => { m.userData.finishKey = name; });
        });
        refreshFinishes();
    }
    host.querySelectorAll('[data-color]').forEach((b) => b.addEventListener('click', () => setColorway(b.dataset.color)));

    // Matte or gloss: the same colors, with a soft-touch or polished surface
    function setSurface(id) {
        surface = id;
        host.querySelectorAll('[data-surface]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.surface === id)));
        refreshFinishes();
    }
    function refreshFinishes() {
        parts.forEach((p) => p.mats.forEach((m) => {
            applyFinish(m, finishFor(m.userData.finishKey), surface);
            m.emissive.copy(glowOf(p, m));
        }));
    }
    host.querySelectorAll('[data-surface]').forEach((b) => b.addEventListener('click', () => setSurface(b.dataset.surface)));

    function setMode(m) {
        mode = m;
        host.querySelectorAll('[data-mode]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === m)));
        if (m === 'assembled' && selected && !selected.shell) select(null);
        else showInfo(selected && selected.info);
    }
    host.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));

    // Click to select; inside parts take priority once the shell is see-through
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    let downAt = null;
    canvas.addEventListener('pointerdown', (e) => { downAt = [e.clientX, e.clientY]; controls.autoRotate = false; });
    canvas.addEventListener('pointerup', (e) => {
        if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 6) return;
        const r = canvas.getBoundingClientRect();
        ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
        ray.setFromCamera(ndc, camera);
        const hits = ray.intersectObjects(parts.map((p) => p.mesh), false);
        const find = (h) => parts.find((p) => p.mesh === h.object);
        // Tapping the orb on the assembled band talks to Joy (when the demo is available)
        if (orbPress && mode === 'assembled' && hits.length && ORB_PARTS.has(find(hits[0]).id)) {
            orbPress();
            return;
        }
        let hit = null;
        if (mode !== 'assembled') { const inner = hits.find((h) => !find(h).shell); hit = inner && find(inner); }
        if (!hit && hits.length) hit = find(hits[0]);
        select(hit === selected ? null : hit || null);
    });

    // Show a pointer over the orb when it can be tapped
    let hoverAt = 0;
    canvas.addEventListener('pointermove', (e) => {
        if (!orbPress || mode !== 'assembled' || e.buttons || performance.now() - hoverAt < 80) return;
        hoverAt = performance.now();
        const r = canvas.getBoundingClientRect();
        ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
        ray.setFromCamera(ndc, camera);
        const first = ray.intersectObjects(parts.map((p) => p.mesh), false)[0];
        const part = first && parts.find((p) => p.mesh === first.object);
        canvas.style.cursor = part && ORB_PARTS.has(part.id) ? 'pointer' : '';
    });

    // Joy's state, shown on the orb while someone is talking to her
    let orbState = 'dormant', orbLevel = 0, orbPress = null;

    // Size the canvas to its box
    const resize = () => {
        const w = canvas.clientWidth, h = canvas.clientHeight;
        if (!w || !h) return;
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    // Only draw while the viewer is on screen
    let visible = true;
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; });
    io.observe(canvas);

    let last = performance.now(), raf = 0, alive = true;
    function frame(now) {
        if (!alive) return;
        raf = requestAnimationFrame(frame);
        const dt = Math.min(0.1, (now - last) / 1000);
        last = now;
        if (!visible) return;
        const k = reduceMotion ? 1 : Math.min(1, dt * 5);
        explode += ((mode === 'exploded' ? 1 : 0) - explode) * k;
        shellFade += ((mode === 'assembled' ? 1 : 0.14) - shellFade) * k;
        // The orb mirrors Joy's state: breathing at rest, brighter and warmer while she listens, pulsing with her voice
        const glow = reduceMotion && orbState === 'dormant' ? 1 : orbGlow(orbState, orbLevel, now);
        parts.forEach((p) => {
            if (p !== selected) p.mats.forEach((m) => {
                if (!m.userData.breathe) return;
                m.emissive.copy(m.userData.glow);
                if (orbState === 'listening') m.emissive.lerp(LISTENING_TINT, 0.5);
                m.emissive.multiplyScalar(glow);
            });
            if (p.shell) {
                p.mats.forEach((m) => { m.opacity = shellFade; m.depthWrite = shellFade > 0.95; });
            } else {
                p.mesh.position.copy(p.home).addScaledVector(p.out, explode);
            }
        });
        controls.update();
        renderer.render(scene, camera);
    }
    raf = requestAnimationFrame(frame);

    const handle = {
        stage: host.querySelector('.jb-stage'),
        setOrb(state, level = 0) {
            orbState = state;
            orbLevel = level;
            // Hold still while talking so the orb stays in view
            if (state !== 'dormant') controls.autoRotate = false;
        },
        onOrbPress(fn) { orbPress = fn; },
    };

    // Where the band's orb is on screen, so Joy can fly into it (null until the model loads or when off screen)
    const orbBox = new THREE.Box3(), orbCenter = new THREE.Vector3();
    // What the visitor is looking at, so Joy can open the conversation with something that fits
    handle.getView = () => ({ view: mode, colorway: colorwayId, surface });
    handle.orbScreen = () => {
        const orb = parts.find((p) => p.id === 'Orb_Frosted_PC');
        if (!orb) return null;
        orbBox.setFromObject(orb.mesh).getCenter(orbCenter).project(camera);
        const r = canvas.getBoundingClientRect();
        if (!r.width || orbCenter.z > 1) return null;
        return { x: r.left + (orbCenter.x + 1) / 2 * r.width, y: r.top + (1 - orbCenter.y) / 2 * r.height };
    };

    return {
        ...handle,
        dispose() {
            alive = false;
            cancelAnimationFrame(raf);
            ro.disconnect();
            io.disconnect();
            controls.dispose();
            scene.traverse((o) => {
                if (o.geometry) o.geometry.dispose();
                const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
                ms.forEach((m) => m.dispose());
            });
            pmrem.dispose();
            renderer.dispose();
        }
    };
}
