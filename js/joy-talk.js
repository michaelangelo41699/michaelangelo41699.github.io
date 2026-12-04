// js/joy-talk.js
// "Talk to Joy" on the JoyBand page: tap the orb (or the button) and have a short voice conversation with Joy.
//
// Flow: Cloudflare Turnstile (invisible bot check) -> POST /api/demo/session -> single-use ticket
//       -> WebSocket /ws/demo -> mic audio up (16 kHz PCM16) and Joy's voice down (24 kHz PCM16).
// The demo session on the server has no tools and no personal data; nothing is recorded.

const TURNSTILE_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
const USER_SPEAKING_LEVEL = 0.12; // same display threshold as Joy's desktop orb

// Joy's replies carry voice-tone tags like <emotion value="warm"/>; they shape her voice but never belong in captions
const cleanCaption = (text) => String(text).replace(/<emotion\b[^>]*\/?>/gi, ' ').replace(/\s+/g, ' ').trim();

// Mic capture on the audio thread: 48 kHz -> 16 kHz PCM16 (3:1 averaging decimation, as in Joy's desktop
// CaptureWorklet), ~85 ms per frame, plus a loudness level for the orb.
const CAPTURE_WORKLET = `
class JoyDemoCapture extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(4095); this.i = 0; }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (!ch) return true;
    for (let k = 0; k < ch.length; k++) {
      this.buf[this.i++] = ch[k];
      if (this.i === this.buf.length) { this.flush(); this.i = 0; }
    }
    return true;
  }
  flush() {
    const n = this.buf.length / 3, out = new Int16Array(n);
    let sum = 0;
    for (let k = 0; k < n; k++) {
      const j = k * 3, v = Math.max(-1, Math.min(1, (this.buf[j] + this.buf[j + 1] + this.buf[j + 2]) / 3));
      out[k] = v < 0 ? v * 0x8000 : v * 0x7fff;
      sum += v * v;
    }
    this.port.postMessage({ pcm: out.buffer, rms: Math.sqrt(sum / n) }, [out.buffer]);
  }
}
registerProcessor('joy-demo-capture', JoyDemoCapture);
`;

let turnstileReady = null;
function loadTurnstile() {
    if (!turnstileReady) {
        turnstileReady = new Promise((resolve, reject) => {
            if (window.turnstile) return resolve(window.turnstile);
            const s = document.createElement('script');
            s.src = TURNSTILE_SRC;
            s.async = true;
            s.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error('Turnstile unavailable')));
            s.onerror = () => { turnstileReady = null; reject(new Error('Turnstile failed to load')); };
            document.head.appendChild(s);
        });
    }
    return turnstileReady;
}

// Runs the invisible bot check and resolves with a one-time token
async function challengeToken(siteKey, mount) {
    const ts = await loadTurnstile();
    return new Promise((resolve, reject) => {
        const box = document.createElement('div');
        mount.appendChild(box);
        const done = (fn, v) => { try { ts.remove(id); } catch { /* already removed */ } box.remove(); fn(v); };
        const id = ts.render(box, {
            sitekey: siteKey,
            appearance: 'interaction-only',
            callback: (token) => done(resolve, token),
            'error-callback': () => done(reject, new Error('challenge_failed')),
            'timeout-callback': () => done(reject, new Error('challenge_timeout')),
        });
    });
}

const MESSAGES = {
    visitor_limit: 'That’s all the conversations for today on this device. Come back tomorrow, or email Michael.',
    daily_limit: 'Joy has talked to a lot of visitors today. Please try again tomorrow.',
    demo_disabled: 'Talking to Joy is paused right now.',
    mic_denied: 'Joy needs your microphone to hear you. Allow it in your browser and try again.',
    unsupported: 'This browser can’t stream audio to Joy. Try a recent Chrome, Edge, Safari or Firefox.',
    default: 'Joy couldn’t connect just now. Please try again in a moment.',
};

/**
 * Adds "Talk to Joy" to a mounted JoyBand viewer.
 * viewer: { stage, setOrb(state, level), onOrbPress(fn) } from mountJoyBand
 * config: { api, turnstileSiteKey }
 */
export function attachJoyTalk(viewer, { api, turnstileSiteKey }) {
    const stage = viewer.stage;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'jb-talk';
    button.innerHTML = '<span class="jb-talk-dot" aria-hidden="true"></span><span class="jb-talk-label">Talk to Joy</span>';
    const panel = document.createElement('div');
    panel.className = 'jb-talk-panel';
    panel.setAttribute('aria-live', 'polite');
    panel.innerHTML = `
        <p class="jb-module">Talking to Joy <span class="jb-talk-time"></span></p>
        <p class="jb-talk-joy"></p>
        <p class="jb-talk-you"></p>
        <p class="jb-talk-note">Your voice goes to Joy’s voice service only for this conversation and isn’t stored.</p>`;
    const challenge = document.createElement('div');
    challenge.className = 'jb-talk-challenge';
    stage.append(button, panel, challenge);
    const ui = {
        label: button.querySelector('.jb-talk-label'),
        time: panel.querySelector('.jb-talk-time'),
        joy: panel.querySelector('.jb-talk-joy'),
        you: panel.querySelector('.jb-talk-you'),
    };

    let session = null;
    const toggle = () => (session ? session.stop('client_end') : start());
    button.addEventListener('click', toggle);
    viewer.onOrbPress(toggle);

    function setStatus(state) {
        stage.classList.toggle('jb-talking', state !== 'idle');
        button.dataset.state = state;
        ui.label.textContent = state === 'idle' ? 'Talk to Joy' : state === 'connecting' ? 'Connecting…' : 'End';
    }

    function showMessage(text) {
        stage.classList.add('jb-talking');
        ui.joy.textContent = text;
        ui.you.textContent = '';
        ui.time.textContent = '';
        setTimeout(() => { if (!session) stage.classList.remove('jb-talking'); }, 6000);
    }

    async function start() {
        if (!window.AudioWorkletNode || !navigator.mediaDevices?.getUserMedia || !window.WebSocket) {
            showMessage(MESSAGES.unsupported);
            return;
        }
        session = createSession();
        try {
            await session.run();
        } catch (err) {
            const code = err && err.message;
            session?.stop('error', true);
            showMessage(MESSAGES[code] || MESSAGES.default);
        }
    }

    function createSession() {
        let ws = null, ctx = null, stream = null, capture = null, outGain = null, outAnalyser = null;
        let nextPlay = 0, sources = [], timer = null, ended = false;
        let micLevel = 0, waitingForReply = false, deadline = 0, raf = 0;
        const levels = new Float32Array(256);

        const self = {
            async run() {
                setStatus('connecting');
                ui.joy.textContent = '';
                ui.you.textContent = '';
                viewer.setOrb('connecting', 0);

                // Audio first, inside the tap, so browsers allow sound and the mic
                ctx = new AudioContext({ sampleRate: 48000 });
                await ctx.resume();
                try {
                    stream = await navigator.mediaDevices.getUserMedia({
                        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
                    });
                } catch {
                    throw new Error('mic_denied');
                }
                if (ended) return;

                const token = await challengeToken(turnstileSiteKey, challenge);
                const res = await fetch(`${api}/api/demo/session`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ turnstileToken: token }),
                });
                const body = await res.json().catch(() => ({}));
                if (!res.ok) throw new Error(body.error || 'default');
                if (ended) return;

                await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([CAPTURE_WORKLET], { type: 'application/javascript' })));
                capture = new AudioWorkletNode(ctx, 'joy-demo-capture');
                ctx.createMediaStreamSource(stream).connect(capture);
                outAnalyser = ctx.createAnalyser();
                outAnalyser.fftSize = 512;
                outGain = ctx.createGain();
                outGain.connect(outAnalyser).connect(ctx.destination);

                ws = new WebSocket(`${api.replace(/^http/, 'ws')}/ws/demo?ticket=${encodeURIComponent(body.ticket)}`);
                ws.binaryType = 'arraybuffer';
                capture.port.onmessage = (e) => {
                    micLevel = e.data.rms * 6;
                    if (ws && ws.readyState === WebSocket.OPEN && !ended) ws.send(e.data.pcm);
                };
                ws.onmessage = (e) => (typeof e.data === 'string' ? onEvent(JSON.parse(e.data)) : play(e.data));
                ws.onclose = () => self.stop('closed');
                ws.onerror = () => self.stop('error');
                tick();
            },
            stop(reason, silent) {
                if (ended) return;
                ended = true;
                cancelAnimationFrame(raf);
                clearInterval(timer);
                try { if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'end' })); } catch { /* closed */ }
                try { ws && ws.close(); } catch { /* closed */ }
                stream && stream.getTracks().forEach((t) => t.stop());
                sources.forEach((s) => { try { s.stop(); } catch { /* done */ } });
                ctx && ctx.close().catch(() => {});
                session = null;
                viewer.setOrb('dormant', 0);
                setStatus('idle');
                if (!silent) {
                    ui.time.textContent = '';
                    if (reason === 'time_limit') {
                        // Keep the captions up briefly so the visitor sees why it ended
                        stage.classList.add('jb-talking');
                        ui.you.textContent = 'That’s the end of the demo. Thanks for talking with Joy.';
                        setTimeout(() => { if (!session) stage.classList.remove('jb-talking'); }, 5000);
                    }
                }
            },
        };

        function onEvent(msg) {
            if (msg.type === 'ready') {
                setStatus('live');
                deadline = Date.now() + msg.seconds * 1000;
                timer = setInterval(() => {
                    const left = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
                    ui.time.textContent = `· 0:${String(left).padStart(2, '0')}`;
                }, 250);
            } else if (msg.type === 'transcript' && msg.text) {
                if (msg.role === 'user') {
                    ui.you.textContent = `You: ${msg.text}`;
                    if (msg.is_final) waitingForReply = true;
                } else {
                    ui.joy.textContent = cleanCaption(msg.text);
                }
            } else if (msg.type === 'interrupted') {
                // You started talking over Joy: stop her audio right away
                sources.forEach((s) => { try { s.stop(); } catch { /* done */ } });
                sources = [];
                nextPlay = 0;
            } else if (msg.type === 'ended') {
                self.stop(msg.reason);
            } else if (msg.type === 'error' || msg.type === 'voice_error') {
                ui.joy.textContent = MESSAGES.default;
            }
        }

        // Joy's voice arrives as 24 kHz PCM16 chunks; schedule them back to back
        function play(buf) {
            if (!ctx || ended || !buf.byteLength) return;
            waitingForReply = false;
            const pcm = new Int16Array(buf);
            const audio = ctx.createBuffer(1, pcm.length, 24000);
            const ch = audio.getChannelData(0);
            for (let i = 0; i < pcm.length; i++) ch[i] = pcm[i] / 0x8000;
            const src = ctx.createBufferSource();
            src.buffer = audio;
            src.connect(outGain);
            nextPlay = Math.max(nextPlay, ctx.currentTime + 0.08);
            src.start(nextPlay);
            nextPlay += audio.duration;
            sources.push(src);
            src.onended = () => { sources = sources.filter((s) => s !== src); };
        }

        // Mirror Joy's real orb states on the band
        function tick() {
            if (ended) return;
            raf = requestAnimationFrame(tick);
            outAnalyser.getFloatTimeDomainData(levels);
            let sum = 0;
            for (let i = 0; i < levels.length; i++) sum += levels[i] * levels[i];
            const out = Math.min(1, Math.sqrt(sum / levels.length) * 5);
            const speaking = sources.length > 0 && ctx.currentTime < nextPlay;
            if (!deadline) viewer.setOrb('connecting', 0);
            else if (speaking) viewer.setOrb('speaking', out);
            else if (micLevel > USER_SPEAKING_LEVEL) viewer.setOrb('listening', Math.min(1, micLevel));
            else if (waitingForReply) viewer.setOrb('thinking', 0);
            else viewer.setOrb('ambient', 0);
        }

        return self;
    }

    return {
        dispose() {
            if (session) session.stop('disposed', true);
            button.remove();
            panel.remove();
            challenge.remove();
        },
    };
}
