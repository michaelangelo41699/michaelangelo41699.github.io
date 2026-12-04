// js/joy-presence.js
// Joy, floating free on the site: an ember orb that wanders through the 3D scene (past the stars, around the
// brain, peeking out from behind it), follows the visitor's cursor when she's curious, and talks when tapped.
//
// Joy has three places to be:
//   world   - inside the brain scene, so the brain can hide her and she can drift among the stars
//   overlay - a small floating orb above a project page or the resume, wandering the margins
//   home    - inside JoyBand's orb, when a visitor talks to her through the band on its project page
// A "Talk to Joy" button is always on screen as the reliable way to reach her.

import * as THREE from 'three';
import { createOrb } from './joy-orb.js?v=20261203i';
import { createJoyVoice } from './joy-talk.js?v=20261203i';

const WORLD_RADIUS = 0.05;       // Joy's size in the brain scene (the brain is about 1.6 units tall)
const OVERLAY_SIZE = 132;        // CSS px of the floating canvas used above pages
const MOODS = ['roam', 'follow', 'orbit', 'peek'];

const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function createJoyPresence({ scene, camera, renderer, talk, currentPage, modalElement, reduceMotion = false }) {
    const isPhone = () => window.innerWidth <= 768;
    const voice = createJoyVoice({ api: talk.api, turnstileSiteKey: talk.turnstileSiteKey, challengeMount: document.body });

    // ---------------- World orb (in the brain scene) ----------------
    const world = createOrb(WORLD_RADIUS);
    world.setVisible(false);
    scene.add(world.group);
    const pos = new THREE.Vector3(1.4, 0.7, 0.2);
    const vel = new THREE.Vector3();
    const target = pos.clone();
    world.group.position.copy(pos);

    // ---------------- Overlay orb (above pages) ----------------
    const overlayButton = document.createElement('button');
    overlayButton.type = 'button';
    overlayButton.className = 'joy-float';
    overlayButton.setAttribute('aria-label', 'Talk to Joy');
    overlayButton.hidden = true;
    const overlayCanvas = document.createElement('canvas');
    overlayButton.appendChild(overlayCanvas);
    document.body.appendChild(overlayButton);
    let overlay = null; // created on first use, so pages that never open a panel pay nothing
    function ensureOverlay() {
        if (overlay) return overlay;
        const r = new THREE.WebGLRenderer({ canvas: overlayCanvas, alpha: true, antialias: true });
        r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        r.setSize(OVERLAY_SIZE, OVERLAY_SIZE, false);
        const s = new THREE.Scene();
        const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
        cam.position.set(0, 0, 9);
        const orb = createOrb(0.62, { depthTest: false });
        s.add(orb.group);
        overlay = { renderer: r, scene: s, camera: cam, orb };
        return overlay;
    }
    const ov = { x: window.innerWidth - 90, y: window.innerHeight * 0.4, vx: 0, vy: 0, tx: 0, ty: 0, scale: 1, nextPick: 0 };

    // ---------------- Talk UI: constant button + caption bubble ----------------
    const call = document.createElement('button');
    call.type = 'button';
    call.className = 'joy-call';
    call.innerHTML = '<span class="joy-call-dot" aria-hidden="true"></span><span class="joy-call-label">Talk to Joy</span>';
    const bubble = document.createElement('div');
    bubble.className = 'joy-bubble';
    bubble.setAttribute('role', 'status');
    bubble.setAttribute('aria-live', 'polite');
    bubble.hidden = true;
    bubble.innerHTML = `
        <div class="joy-bubble-head"><span class="joy-bubble-name">Joy</span><span class="joy-bubble-time"></span>
            <button type="button" class="joy-bubble-end" aria-label="End conversation">End</button></div>
        <p class="joy-bubble-joy"></p>
        <p class="joy-bubble-you"></p>
        <p class="joy-bubble-note">Your voice goes to Joy’s voice service only for this conversation and isn’t stored.</p>`;
    document.body.append(call, bubble);
    const ui = {
        label: call.querySelector('.joy-call-label'),
        time: bubble.querySelector('.joy-bubble-time'),
        joy: bubble.querySelector('.joy-bubble-joy'),
        you: bubble.querySelector('.joy-bubble-you'),
    };

    // ---------------- State ----------------
    let mode = 'world';          // world | overlay | home
    let appeared = false;
    let talking = false;         // a conversation is open (connecting or live)
    let orbState = 'ambient', orbLevel = 0;
    let band = null;             // the JoyBand viewer, while its project page is open
    let goingHome = false;       // flying into the band's orb
    let goingHomeSince = 0;
    let mood = 'roam', moodUntil = 0, outOfView = 0, hiddenFor = 0;
    let orbitAngle = rand(0, Math.PI * 2), peekSide = 1, peekFlip = 0;
    let anchor = null;           // keeps Joy beside the camera while it moves between sections
    let hideBubbleAt = 0;
    const pointer = { x: -1, y: -1, t: 0, vx: 0, vy: 0, inside: false };
    let pageSince = performance.now();
    window.addEventListener('hashchange', () => { pageSince = performance.now(); });

    // ---------------- Helpers ----------------
    const tmp = new THREE.Vector3();
    function viewPoint(ndcX, ndcY, dist, out = new THREE.Vector3()) {
        out.set(ndcX, ndcY, 0.5).unproject(camera).sub(camera.position).normalize().multiplyScalar(dist).add(camera.position);
        return out;
    }
    function toScreen(v) {
        tmp.copy(v).project(camera);
        return { x: (tmp.x + 1) / 2 * window.innerWidth, y: (1 - tmp.y) / 2 * window.innerHeight, ndcX: tmp.x, ndcY: tmp.y, front: tmp.z < 1 };
    }
    function modalOpen() { return !!modalElement && modalElement.classList.contains('visible'); }

    function pickMood(now) {
        const weights = { roam: 3, follow: pointer.inside && now - pointer.t < 6000 ? 3.5 : 0.3, orbit: 2, peek: 1.6 };
        const total = MOODS.reduce((a, m) => a + weights[m], 0);
        let r = Math.random() * total;
        mood = MOODS.find((m) => (r -= weights[m]) <= 0) || 'roam';
        moodUntil = now + rand(5000, 10000);
        if (mood === 'roam') pickRoam();
        if (mood === 'peek') { peekSide = Math.random() < 0.5 ? -1 : 1; peekFlip = now + rand(1600, 2600); }
    }
    function pickRoam() {
        // Anywhere in view: in front of the brain, beside it, or far back among the stars
        const phone = isPhone();
        viewPoint(rand(-0.8, 0.8), rand(phone ? -0.35 : -0.7, 0.7), rand(1.0, 3.4), target);
    }

    // ---------------- Behavior (world) ----------------
    function updateWorld(dt, now, transition) {
        if (talking && !goingHome) {
            // Come forward and settle where she's easy to see and talk to
            viewPoint(isPhone() ? 0.55 : 0.6, isPhone() ? 0.02 : -0.2, 1.15, target);
        } else if (transition) {
            // Travel alongside the camera to the next section
            if (!anchor) {
                const s = toScreen(pos);
                anchor = { x: clamp(s.ndcX, -0.75, 0.75), y: clamp(s.ndcY, -0.6, 0.6), d: clamp(pos.distanceTo(camera.position), 1.1, 2.6) };
            }
            viewPoint(anchor.x, anchor.y, anchor.d, target);
        } else {
            anchor = null;
            if (now > moodUntil) pickMood(now);
            if (mood === 'follow') {
                if (pointer.inside) {
                    // Trail just behind the cursor, at her current depth
                    const nx = pointer.x / window.innerWidth * 2 - 1, ny = -(pointer.y / window.innerHeight * 2 - 1);
                    const d = clamp(pos.distanceTo(camera.position), 1.0, 2.4);
                    viewPoint(nx + 0.09, ny - 0.07, d, target);
                }
            } else if (mood === 'orbit') {
                // Circle the brain; part of each lap passes behind it
                orbitAngle += dt * 0.35;
                target.set(Math.cos(orbitAngle) * 1.25, Math.sin(orbitAngle * 0.7) * 0.45, Math.sin(orbitAngle) * 1.25);
            } else if (mood === 'peek') {
                // Hide behind the brain, then lean out one side and back
                if (now > peekFlip) { peekSide = -peekSide; peekFlip = now + rand(1500, 2800); }
                const away = tmp.set(0, 0, 0).sub(camera.position).normalize();
                const right = new THREE.Vector3().crossVectors(away, camera.up).normalize();
                target.copy(away).multiplyScalar(0.95).addScaledVector(right, 0.78 * peekSide).add(new THREE.Vector3(0, 0.28, 0));
            }
        }

        // A soft spring toward the target, with a little drift so she never sits perfectly still
        const k = talking ? 3.2 : 1.6, c = talking ? 3.4 : 2.0;
        const ax = (target.x - pos.x) * k - vel.x * c;
        const ay = (target.y - pos.y) * k - vel.y * c;
        const az = (target.z - pos.z) * k - vel.z * c;
        vel.x += ax * dt; vel.y += ay * dt; vel.z += az * dt;
        const maxSpeed = transition ? 6 : 1.3;
        if (vel.length() > maxSpeed) vel.setLength(maxSpeed);

        // Shy curiosity: a fast swipe at her makes her dart aside
        const s = toScreen(pos);
        if (!talking && pointer.inside && s.front) {
            const dx = s.x - pointer.x, dy = s.y - pointer.y, dist = Math.hypot(dx, dy);
            const speed = Math.hypot(pointer.vx, pointer.vy);
            if (dist < 90 && speed > 700) {
                const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
                const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
                vel.addScaledVector(right, (dx / (dist || 1)) * 1.4).addScaledVector(up, (-dy / (dist || 1)) * 1.4);
            }
        }
        pos.addScaledVector(vel, dt);

        // Never too close to the camera
        const camDist = pos.distanceTo(camera.position);
        if (camDist < 0.6) pos.sub(camera.position).setLength(0.6).add(camera.position);

        // If she has wandered out of view for a while, bring her back
        const visible = s.front && Math.abs(s.ndcX) < 1.1 && Math.abs(s.ndcY) < 1.1;
        outOfView = visible ? 0 : outOfView + dt;
        if (outOfView > 2.5 && !talking && !transition) { mood = 'roam'; moodUntil = now + 6000; pickRoam(); outOfView = 0; }

        // Hiding behind the brain is part of the game, but only for a few seconds at a time
        const brainDist = camera.position.length();
        const brainScreen = toScreen(tmp.set(0, 0, 0));
        const edge = toScreen(new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0).multiplyScalar(0.8));
        const brainRadiusPx = Math.hypot(edge.x - brainScreen.x, edge.y - brainScreen.y);
        const behind = camDist > brainDist && Math.hypot(s.x - brainScreen.x, s.y - brainScreen.y) < brainRadiusPx * 0.85;
        hiddenFor = behind ? hiddenFor + dt : 0;
        if (hiddenFor > (mood === 'peek' ? 3.5 : 2) && !talking && !transition) {
            mood = 'roam'; moodUntil = now + 6000; viewPoint(rand(-0.8, 0.8), rand(-0.6, 0.6), rand(1.0, 1.6), target); hiddenFor = 0;
        }

        const wobble = reduceMotion ? 0 : 1;
        world.group.position.set(
            pos.x + Math.sin(now * 0.0009) * 0.025 * wobble,
            pos.y + Math.sin(now * 0.0013 + 1) * 0.035 * wobble,
            pos.z + Math.sin(now * 0.0007 + 2) * 0.025 * wobble,
        );
        world.group.lookAt(camera.position);
        world.update(dt);
        return s;
    }

    // ---------------- Behavior (overlay, above pages) ----------------
    function overlaySpot(now) {
        const W = window.innerWidth, H = window.innerHeight;
        if (reduceMotion || isPhone()) return isPhone() ? { x: W - 41, y: H - 180 } : { x: W - 70, y: 140 };
        const r = modalElement ? modalElement.getBoundingClientRect() : { left: W, right: W };
        const leftGap = r.left, rightGap = W - r.right;
        const gap = Math.max(leftGap, rightGap);
        if (gap < 110) return { x: W - 60, y: H - 90 };
        if (now > ov.nextPick) {
            ov.nextPick = now + rand(4000, 8000);
            const onRight = rightGap >= leftGap;
            const x0 = onRight ? r.right + 50 : 50, x1 = onRight ? W - 50 : r.left - 50;
            ov.tx = rand(Math.min(x0, x1), Math.max(x0, x1));
            ov.ty = rand(150, H - 110);
        }
        return { x: ov.tx, y: ov.ty };
    }

    function updateOverlay(dt, now) {
        const o = ensureOverlay();
        let tx, ty, wantScale = 1;
        if (goingHome && band) {
            const p = band.orbScreen && band.orbScreen();
            if (p) { tx = p.x; ty = p.y; wantScale = 0.35; }
            if (p && (Math.hypot(ov.x - p.x, ov.y - p.y) < 30 || performance.now() - goingHomeSince > 1600)) {
                // She's inside the band now; the band's orb shows her state
                goingHome = false;
                mode = 'home';
                overlayButton.hidden = true;
                return;
            }
        }
        if (tx === undefined) {
            const spot = overlaySpot(now);
            tx = spot.x; ty = spot.y;
            // Lean a little toward the cursor when it's close
            if (pointer.inside && !reduceMotion) {
                const dx = pointer.x - ov.x, dy = pointer.y - ov.y, d = Math.hypot(dx, dy);
                if (d < 220) { tx += dx * 0.12; ty += dy * 0.12; }
            }
        }
        const k = goingHome ? 9 : 2.2, c = goingHome ? 6 : 2.4;
        ov.vx += ((tx - ov.x) * k - ov.vx * c) * dt;
        ov.vy += ((ty - ov.y) * k - ov.vy * c) * dt;
        ov.x += ov.vx * dt;
        ov.y += ov.vy * dt;
        ov.scale += (wantScale - ov.scale) * Math.min(1, dt * 5);
        const bob = reduceMotion ? 0 : Math.sin(now * 0.0016) * 4;
        overlayButton.style.transform = `translate(${ov.x - OVERLAY_SIZE / 2}px, ${ov.y - OVERLAY_SIZE / 2 + bob}px) scale(${isPhone() ? ov.scale * 0.72 : ov.scale})`;
        o.orb.setState(orbState, orbLevel);
        o.orb.update(dt);
        o.renderer.render(o.scene, o.camera);
    }

    // ---------------- Switching between places ----------------
    function enterOverlay(from) {
        mode = 'overlay';
        ensureOverlay();
        overlayButton.hidden = false;
        if (from) { ov.x = clamp(from.x, 40, window.innerWidth - 40); ov.y = clamp(from.y, 60, window.innerHeight - 60); }
        ov.vx = ov.vy = 0;
        ov.nextPick = 0;
        world.setVisible(false);
    }
    function enterWorld() {
        mode = 'world';
        overlayButton.hidden = true;
        // Reappear in the scene where she was floating above the page
        const nx = ov.x / window.innerWidth * 2 - 1, ny = -(ov.y / window.innerHeight * 2 - 1);
        viewPoint(nx, ny, 1.5, pos);
        target.copy(pos);
        vel.set(0, 0, 0);
        if (appeared && !reduceMotion) world.setVisible(true);
    }

    // ---------------- Talking ----------------
    function screenOfJoy() {
        if (mode === 'home' && band && band.orbScreen) return band.orbScreen();
        if (mode === 'overlay') return { x: ov.x, y: ov.y };
        return toScreen(world.group.position);
    }
    function placeBubble() {
        if (bubble.hidden) return;
        const p = screenOfJoy() || { x: window.innerWidth - 80, y: 120 };
        const W = window.innerWidth, H = window.innerHeight;
        const bw = bubble.offsetWidth || 300, bh = bubble.offsetHeight || 120;
        if (isPhone()) {
            bubble.style.transform = `translate(${(W - bw) / 2}px, ${H - bh - 150}px)`;
            return;
        }
        const left = p.x > W / 2 ? p.x - bw - 40 : p.x + 40;
        bubble.style.transform = `translate(${clamp(left, 16, W - bw - 16)}px, ${clamp(p.y - bh / 2, 90, H - bh - 16)}px)`;
    }
    // How many times this browser has talked to Joy (kept only in this browser)
    function talksSoFar() {
        try { return Number(localStorage.getItem('joy-talks')) || 0; } catch { return 0; }
    }
    function countTalk() {
        try { localStorage.setItem('joy-talks', String(talksSoFar() + 1)); } catch { /* storage unavailable */ }
    }
    // The section heading the visitor is reading on a project page, if any
    function sectionInView() {
        if (!modalOpen()) return undefined;
        let current;
        modalElement.querySelectorAll('h3').forEach((h) => {
            const top = h.getBoundingClientRect().top;
            if (top < window.innerHeight * 0.45) current = h.textContent.trim();
        });
        return current;
    }
    // What Joy was up to when she was tapped
    function joyDoing() {
        if (reduceMotion) return 'resting';
        if (mode === 'overlay') return 'floating';
        if (hiddenFor > 0 || mood === 'peek') return 'hiding';
        return { roam: 'wandering', follow: 'following', orbit: 'circling' }[mood] || 'wandering';
    }
    // The moment the conversation starts, as fixed choices for Joy's first line
    function moment(trigger) {
        const view = band && band.getView ? band.getView() : {};
        return {
            trigger,
            joyDoing: joyDoing(),
            section: sectionInView(),
            view: view.view,
            colorway: view.colorway,
            surface: view.surface,
            secondsOnPage: Math.round((performance.now() - pageSince) / 1000),
            hour: new Date().getHours(),
            talkedBefore: talksSoFar(),
        };
    }

    function start(viaBand = false, trigger = viaBand ? 'band' : 'button') {
        if (talking) return;
        talking = true;
        ui.joy.textContent = '';
        ui.you.textContent = '';
        ui.time.textContent = '';
        bubble.hidden = false;
        hideBubbleAt = 0;
        const context = moment(trigger);
        if (viaBand && band && mode === 'overlay') { goingHome = true; goingHomeSince = performance.now(); }
        voice.start(currentPage(), context);
    }
    function setOrb(state, level) {
        orbState = state;
        orbLevel = level;
        world.setState(state, level);
        if (band) band.setOrb(mode === 'home' ? state : 'dormant', mode === 'home' ? level : 0);
    }

    voice.on('status', (s) => {
        call.dataset.state = s;
        ui.label.textContent = s === 'idle' ? 'Talk to Joy' : s === 'connecting' ? 'Connecting…' : 'End';
        call.setAttribute('aria-label', s === 'idle' ? 'Talk to Joy' : s === 'connecting' ? 'Connecting to Joy' : 'End conversation with Joy');
        document.body.classList.toggle('joy-talking', s !== 'idle');
        if (s === 'live') countTalk();
    });
    voice.on('orb', setOrb);
    voice.on('time', (left) => { ui.time.textContent = `0:${String(left).padStart(2, '0')}`; });
    voice.on('caption', ({ role, text }) => {
        if (role === 'user') ui.you.textContent = `You: ${text}`;
        else ui.joy.textContent = text;
    });
    voice.on('error', (message) => {
        bubble.hidden = false;
        ui.joy.textContent = message;
        hideBubbleAt = performance.now() + 7000;
    });
    voice.on('end', (reason) => {
        talking = false;
        goingHome = false;
        if (reason === 'time_limit') ui.you.textContent = 'That’s the end of the demo. Thanks for talking with Joy.';
        if (!hideBubbleAt) hideBubbleAt = performance.now() + (reason === 'client_end' ? 800 : 4500);
        if (mode === 'home') {
            // Step back out of the band
            const p = band && band.orbScreen && band.orbScreen();
            enterOverlay(p || null);
            ov.scale = 0.35;
            if (!modalOpen()) enterWorld();
        }
        if (band) band.setOrb('dormant', 0);
    });

    call.addEventListener('click', () => (talking ? voice.stop() : start(false)));
    bubble.querySelector('.joy-bubble-end').addEventListener('click', () => voice.stop());
    overlayButton.addEventListener('click', () => { if (!talking) start(false, 'orb'); });

    // Tap Joy in the scene
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    let downAt = null, hoverAt = 0;
    const canvas = renderer.domElement;
    function hitsJoy(e) {
        if (mode !== 'world' || world.visibility < 0.5) return false;
        ndc.set(e.clientX / window.innerWidth * 2 - 1, -(e.clientY / window.innerHeight * 2 - 1));
        ray.setFromCamera(ndc, camera);
        return ray.intersectObject(world.hit, false).length > 0;
    }
    canvas.addEventListener('pointerdown', (e) => { downAt = [e.clientX, e.clientY]; });
    canvas.addEventListener('pointerup', (e) => {
        if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 6) return;
        if (!talking && hitsJoy(e)) start(false, 'orb');
    });
    canvas.addEventListener('pointermove', (e) => {
        if (e.buttons || performance.now() - hoverAt < 90) return;
        hoverAt = performance.now();
        canvas.style.cursor = hitsJoy(e) ? 'pointer' : '';
    });
    window.addEventListener('pointermove', (e) => {
        const now = performance.now(), dt = Math.max(1, now - pointer.t) / 1000;
        if (pointer.t) { pointer.vx = (e.clientX - pointer.x) / dt; pointer.vy = (e.clientY - pointer.y) / dt; }
        pointer.x = e.clientX; pointer.y = e.clientY; pointer.t = now; pointer.inside = true;
    }, { passive: true });
    document.addEventListener('pointerleave', () => { pointer.inside = false; });

    // ---------------- Per-frame ----------------
    return {
        /** Joy drifts in from the edge of the network once the site has finished arriving */
        appear() {
            if (appeared) return;
            appeared = true;
            if (reduceMotion) { enterOverlay({ x: window.innerWidth - 70, y: 140 }); return; }
            viewPoint(0.95, 0.55, 2.6, pos);
            target.copy(pos);
            pickMood(performance.now());
            world.setVisible(true);
        },
        update(dt, now, { transition = false } = {}) {
            if (!appeared) return;
            pointer.vx *= 0.9; pointer.vy *= 0.9;
            const open = modalOpen();
            if (mode === 'world' && (open || reduceMotion)) enterOverlay(toScreen(world.group.position));
            else if (mode === 'overlay' && !open && !reduceMotion && !goingHome && !(talking && band)) enterWorld();
            if (mode === 'world') updateWorld(dt, now, transition);
            else if (mode === 'overlay') updateOverlay(dt, now);
            if (mode !== 'world') world.update(dt);
            if (band && !talking) band.setOrb('dormant', 0);
            if (hideBubbleAt && now > hideBubbleAt && !talking) { bubble.hidden = true; hideBubbleAt = 0; }
            placeBubble();
        },
        /** The JoyBand viewer on its project page: tapping the band's orb sends Joy home into it */
        attachBand(viewer) {
            band = viewer;
            viewer.onOrbPress(() => {
                if (talking) return;
                if (mode !== 'overlay') enterOverlay(null);
                start(true);
            });
        },
        detachBand(viewer) {
            if (band !== viewer) return;
            if (mode === 'home') {
                if (talking) voice.stop();
                enterOverlay(null);
            }
            goingHome = false;
            band = null;
        },
    };
}
