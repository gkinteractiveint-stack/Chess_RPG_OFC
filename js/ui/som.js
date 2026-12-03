/**
 * som.js — Efeitos sonoros sintetizados com Web Audio (zero arquivos de áudio).
 * O contexto de áudio só é criado no primeiro gesto do usuário (exigência dos navegadores).
 * A preferência mudo/ligado fica no localStorage (com try/catch: modo privado pode bloquear).
 */

let ctx = null;
let mudo = false;
try { mudo = localStorage.getItem("xadrez.mudo") === "1"; } catch { /* sem storage */ }

function audio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === "suspended") ctx.resume();
  return ctx;
}

/** Nota simples com envelope rápido. */
function tom(freq, dur = 0.12, tipo = "sine", vol = 0.2, atraso = 0, deslize = 0) {
  const a = audio(); if (!a) return;
  const t = a.currentTime + atraso;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = tipo;
  o.frequency.setValueAtTime(freq, t);
  if (deslize) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + deslize), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination);
  o.start(t); o.stop(t + dur + 0.02);
}

/** "Toc" de madeira: ruído curto filtrado + grave. */
function toc(vol = 0.5, freq = 900) {
  const a = audio(); if (!a) return;
  const t = a.currentTime;
  const buf = a.createBuffer(1, a.sampleRate * 0.05, a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 4);
  const src = a.createBufferSource(); src.buffer = buf;
  const f = a.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = freq; f.Q.value = 1.2;
  const g = a.createGain(); g.gain.value = vol;
  src.connect(f).connect(g).connect(a.destination);
  src.start(t);
  tom(140, 0.09, "sine", vol * 0.5, 0, -60);
}

const SONS = {
  selecionar: () => tom(660, 0.07, "triangle", 0.08, 0, 220),
  mover: () => toc(0.55, 850),
  capturar: () => { toc(0.8, 1400); tom(220, 0.18, "square", 0.05, 0.01, -120); },
  roque: () => { toc(0.5, 800); setTimeout(() => toc(0.5, 950), 110); },
  xeque: () => { tom(880, 0.12, "square", 0.07); tom(660, 0.18, "square", 0.07, 0.12); },
  erro: () => tom(160, 0.16, "sawtooth", 0.06, 0, -40),
  inicio: () => [523, 659, 784].forEach((f, i) => tom(f, 0.16, "triangle", 0.12, i * 0.08)),
  vitoria: () => [523, 659, 784, 1046].forEach((f, i) => tom(f, 0.28, "triangle", 0.14, i * 0.11)),
  empate: () => [523, 440].forEach((f, i) => tom(f, 0.3, "sine", 0.12, i * 0.15)),
  pop: () => tom(520, 0.06, "sine", 0.1, 0, 380),
  tique: () => tom(1200, 0.03, "square", 0.025),
};

export function tocar(nome) {
  if (mudo) return;
  try { SONS[nome]?.(); } catch { /* áudio indisponível: segue o jogo */ }
}

export const estaMudo = () => mudo;
export function alternarMudo() {
  mudo = !mudo;
  try { localStorage.setItem("xadrez.mudo", mudo ? "1" : "0"); } catch { /* ok */ }
  return mudo;
}
