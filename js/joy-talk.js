// js/joy-talk.js
// The voice connection behind "Talk to Joy". No UI here: js/joy-presence.js shows Joy and her captions.
//
// Flow: Cloudflare Turnstile (invisible bot check) -> POST /api/demo/session -> single-use ticket
//       -> WebSocket /ws/demo -> mic audio up (16 kHz PCM16) and Joy's voice down (24 kHz PCM16).
// The demo session on the server has no tools and no personal data; nothing is recorded.

const TURNSTILE_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
const USER_SPEAKING_LEVEL = 0.12; // same display threshold as Joy's desktop orb

// Joy's replies carry voice-tone tags like <emotion value="warm"/>; they shape her voice but never belong in captions
// (Gemini sometimes misspells them, e.g. <emot value="calm"/>, so any <emo… value="…"/> tag is removed.)
export const cleanCaption = (text) => String(text)
    .replace(/<\s*emo[a-z]*\b[^>]*\/?>/gi, ' ')
    .replace(/<[^<>]{0,40}value="[a-z_/:]*"\s*\/?>/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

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

export const MESSAGES = {
    visitor_limit: 'That’s all the conversations for today on this device. Come back tomorrow, or email Michael.',
    daily_limit: 'Joy has talked to a lot of visitors today. Please try again tomorrow.',
    demo_disabled: 'Talking to Joy is paused right now.',
    mic_denied: 'Joy needs your microphone to hear you. Allow it in your browser and try again.',
    unsupported: 'This browser can’t stream audio to Joy. Try a recent Chrome, Edge, Safari or Firefox.',
    default: 'Joy couldn’t connect just now. Please try again in a moment.',
};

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

/**
 * One voice line to Joy, shared by every way of starting a conversation on the site.
 * `context` describes the moment the visitor tapped Joy (see joy-presence.js); the server keeps only known values.
 * Events: status(connecting|live|idle), caption({ role, text, final }), orb(state, level),
 *         time(secondsLeft), end(reason), error(message)
 */
export function createJoyVoice({ api, turnstileSiteKey, challengeMount }) {
    const listeners = {};
    const emit = (name, ...args) => (listeners[name] || []).forEach((fn) => fn(...args));
    let session = null;

    function createSession(page, context) {
        let ws = null, ctx = null, stream = null, capture = null, outGain = null, outAnalyser = null;
        let nextPlay = 0, sources = [], timer = null, ended = false;
        let micLevel = 0, waitingForReply = false, deadline = 0, raf = 0;
        const levels = new Float32Array(256);

        const self = {
            async run() {
                emit('status', 'connecting');
                emit('orb', 'connecting', 0);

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

                const token = await challengeToken(turnstileSiteKey, challengeMount);
                const res = await fetch(`${api}/api/demo/session`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ turnstileToken: token, page, context }),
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
            stop(reason) {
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
                emit('orb', 'ambient', 0);
                emit('status', 'idle');
                emit('end', reason);
            },
        };

        function onEvent(msg) {
            if (msg.type === 'ready') {
                emit('status', 'live');
                deadline = Date.now() + msg.seconds * 1000;
                timer = setInterval(() => emit('time', Math.max(0, Math.ceil((deadline - Date.now()) / 1000))), 250);
            } else if (msg.type === 'transcript' && msg.text) {
                const text = msg.role === 'user' ? String(msg.text) : cleanCaption(msg.text);
                if (msg.role === 'user' && msg.is_final) waitingForReply = true;
                if (text) emit('caption', { role: msg.role === 'user' ? 'user' : 'joy', text, final: !!msg.is_final });
            } else if (msg.type === 'interrupted') {
                // The visitor talked over Joy: stop her audio right away
                sources.forEach((s) => { try { s.stop(); } catch { /* done */ } });
                sources = [];
                nextPlay = 0;
            } else if (msg.type === 'ended') {
                self.stop(msg.reason);
            } else if (msg.type === 'error' || msg.type === 'voice_error') {
                emit('error', MESSAGES.default);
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

        // Joy's real orb states: listening while you speak, thinking until she answers, speaking with her voice
        function tick() {
            if (ended) return;
            raf = requestAnimationFrame(tick);
            outAnalyser.getFloatTimeDomainData(levels);
            let sum = 0;
            for (let i = 0; i < levels.length; i++) sum += levels[i] * levels[i];
            const out = Math.min(1, Math.sqrt(sum / levels.length) * 5);
            const speaking = sources.length > 0 && ctx.currentTime < nextPlay;
            if (!deadline) emit('orb', 'connecting', 0);
            else if (speaking) emit('orb', 'speaking', out);
            else if (micLevel > USER_SPEAKING_LEVEL) emit('orb', 'listening', Math.min(1, micLevel));
            else if (waitingForReply) emit('orb', 'thinking', 0);
            else emit('orb', 'ambient', 0);
        }

        return self;
    }

    return {
        on(name, fn) { (listeners[name] = listeners[name] || []).push(fn); },
        get active() { return !!session; },
        async start(page, context = {}) {
            if (session) return;
            if (!window.AudioWorkletNode || !navigator.mediaDevices?.getUserMedia || !window.WebSocket) {
                emit('error', MESSAGES.unsupported);
                return;
            }
            const s = createSession(page, context);
            session = s;
            try {
                await s.run();
            } catch (err) {
                const code = err && err.message;
                s.stop('error');
                emit('error', MESSAGES[code] || MESSAGES.default);
            }
        },
        stop() { if (session) session.stop('client_end'); },
    };
}
