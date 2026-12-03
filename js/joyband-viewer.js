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
    Joy_black_Accent: { color: '#0b0b0d', roughness: 0.35, metalness: 0, clearcoat: 0.6 },
    Joy_black_PC: { color: '#141416', roughness: 0.45, metalness: 0 },
    'Plastic_-_Glossy_(Green)': { color: '#3f8f45', roughness: 0.3, metalness: 0 },
    'Stainless_Steel_-_Satin': { color: '#c9ccd1', roughness: 0.35, metalness: 1 },
    'Aluminum_-_Satin': { color: '#e8eaee', roughness: 0.4, metalness: 1 },
    'Gold_-_Polished': { color: '#f2d27a', roughness: 0.15, metalness: 1 },
    Joy_black_Clasp: { color: '#0e0e10', roughness: 0.4, metalness: 0 },
    'Coating_-_Black_Oxide': { color: '#2b2b2e', roughness: 0.5, metalness: 0.9 }
};

// What each CAD part is. "shell" parts turn see-through in X-ray and Exploded.
const PARTS = {
    LSR_Band_Body: { label: 'Strap', module: 'Band', shell: true, text: 'Liquid silicone rubber (LSR) strap that carries the three modules around the wrist.' },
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
    Dome_Backer_Column: { label: 'Button backer', module: 'CORE', text: 'Supports the snap dome so every press registers cleanly.' },
    Snap_Dome_4mm: { label: '4 mm snap dome', module: 'CORE', text: 'The only button: a flush, tactile tap-to-talk. A press wakes the nRF9151 through a hardware interrupt.' },
    Battery_LiPo_25x18x30_curved: { label: 'Curved LiPo battery', module: 'ENERGY', text: 'A 2.5 × 18 × 30 mm lithium-polymer cell, curved to follow the wrist.' },
    Flex_VOICE_CORE: { label: 'VOICE–CORE link', module: 'Band', text: 'Flexible circuit joining the VOICE and CORE modules through the strap.' },
    Flex_CORE_ENERGY: { label: 'CORE–ENERGY link', module: 'Band', text: 'Flexible circuit joining the CORE and ENERGY modules through the strap.' },
    Pogo_Pad_VBUS_Au: { label: 'Charging pad (power)', module: 'ENERGY', text: 'Flush gold pad for charging. The pads double as the programming and debug (SWD) interface, so there’s no USB-C port.' },
    Pogo_Pad_GND_Au: { label: 'Charging pad (ground)', module: 'ENERGY', text: 'Flush gold pad for charging and debugging.' },
    Magnet_1_NdFeB: { label: 'Alignment magnet', module: 'ENERGY', text: 'NdFeB magnet that snaps the charger onto the gold pads.' },
    Magnet_2_NdFeB: { label: 'Alignment magnet', module: 'ENERGY', text: 'NdFeB magnet that snaps the charger onto the gold pads.' },
    Antenna_Feed_Flex: { label: 'Antenna feed', module: 'Band', text: 'Connects the cellular module to the antenna.' },
    Antenna_Radiator_Flex: { label: 'Antenna', module: 'Band', text: 'Flexible cellular and GNSS antenna that runs along the strap.' },
    Antenna_Feed_Jumper: { label: 'Antenna jumper', module: 'Band', text: 'Short link in the antenna feed.' },
    Buckle_Frame_PC: { label: 'Buckle frame', module: 'Buckle', shell: true, text: 'Polycarbonate buckle frame.' },
    Buckle_Prong_SS316: { label: 'Buckle prong', module: 'Buckle', shell: true, text: '316 stainless steel prong with a black-oxide finish.' }
};

// three.js strips characters like "." from node names; match on letters and digits only
const key = (name) => String(name).replace(/[^A-Za-z0-9_]/g, '');

const MODES = [['assembled', 'Assembled'], ['xray', 'X-ray'], ['exploded', 'Exploded']];

export function mountJoyBand(host, { model, accent = '#7cf2d0', reduceMotion = false } = {}) {
    host.innerHTML = `
        <div class="jb-stage">
            <canvas class="jb-canvas" aria-label="Interactive 3D model of JoyBand"></canvas>
            <div class="jb-modes" role="group" aria-label="View">
                ${MODES.map(([id, label], i) => `<button type="button" data-mode="${id}" aria-pressed="${i === 0}">${label}</button>`).join('')}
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
        const box = new THREE.Box3().setFromObject(root);
        const center = box.getCenter(new THREE.Vector3());
        root.position.sub(center);
        scene.add(root);

        root.traverse((o) => {
            if (!o.isMesh) return;
            const p = PARTS[key(o.name)] || PARTS[key(o.parent && o.parent.name)] || { label: o.name, module: '', text: '' };
            const list = (Array.isArray(o.material) ? o.material : [o.material]).map((m) => {
                const f = FINISH[m.name] || {};
                return new THREE.MeshPhysicalMaterial({
                    color: f.color || '#888', roughness: f.roughness ?? 0.5, metalness: f.metalness ?? 0,
                    sheen: f.sheen || 0, sheenColor: new THREE.Color('#555'), clearcoat: f.clearcoat || 0,
                    side: THREE.DoubleSide, transparent: !!p.shell, emissive: new THREE.Color(0)
                });
            });
            o.material = Array.isArray(o.material) ? list : list[0];
            const c = new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3()).sub(center);
            // Exploded: each internal part lifts above the band and eases outward
            const out = new THREE.Vector3(c.x, 0, c.z).normalize().multiplyScalar(0.9).add(new THREE.Vector3(0, 2.2, 0));
            parts.push({ mesh: o, info: p, shell: !!p.shell, home: o.position.clone(), out, mats: list });
        });

        const size = box.getSize(new THREE.Vector3()).length();
        // Narrow (phone) viewers need the camera farther back to fit the whole band
        const aspect = canvas.clientWidth / Math.max(1, canvas.clientHeight);
        const far = aspect < 1 ? 1.1 / aspect : 1;
        camera.position.set(size * 0.62 * far, size * 0.62 * far, size * 0.95 * far);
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

    function select(part) {
        if (selected) selected.mats.forEach((m) => m.emissive.setRGB(0, 0, 0));
        selected = part;
        if (part) part.mats.forEach((m) => m.emissive.copy(highlight).multiplyScalar(part.shell ? 0.18 : 0.5));
        showInfo(part && part.info);
    }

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
        let hit = null;
        if (mode !== 'assembled') { const inner = hits.find((h) => !find(h).shell); hit = inner && find(inner); }
        if (!hit && hits.length) hit = find(hits[0]);
        select(hit === selected ? null : hit || null);
    });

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
        parts.forEach((p) => {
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

    return {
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
