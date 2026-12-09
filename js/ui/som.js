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

  /* ----- Modo RPG ----- */
  // Investida sobre uma peça com contra-ataque: "clang!" de espadas.
  investida: () => { tom(1320, 0.25, "square", 0.05, 0, -500); tom(990, 0.3, "sawtooth", 0.04, 0.02, -300); toc(0.6, 2200); },
  // Entrada na batalha: ruído subindo + pancada.
  choque: () => { ruido(0.55, 0.35, 400, 4000); tom(90, 0.5, "sawtooth", 0.12, 0.3, -50); },
  cursor: () => tom(1500, 0.035, "square", 0.04),
  confirmar: () => { tom(880, 0.05, "square", 0.05); tom(1320, 0.07, "square", 0.05, 0.05); },
  golpe: () => { ruido(0.12, 0.5, 2500, 600); tom(180, 0.12, "square", 0.09, 0, -100); },
  critico: () => { ruido(0.18, 0.7, 3500, 800); tom(260, 0.2, "sawtooth", 0.1, 0, -180); tom(1400, 0.12, "square", 0.05, 0.05, 400); },
  magia: () => [660, 880, 1175, 1568].forEach((f, i) => tom(f, 0.22, "triangle", 0.07, i * 0.06, 120)),
  cura: () => [784, 988, 1319].forEach((f, i) => tom(f, 0.3, "sine", 0.09, i * 0.09, 60)),
  escudo: () => { tom(520, 0.18, "triangle", 0.09, 0, 260); tom(780, 0.22, "sine", 0.06, 0.05); },
  morte: () => { tom(400, 0.6, "sawtooth", 0.07, 0, -360); ruido(0.5, 0.25, 900, 120); },

  /* ----- Super Aleatório ----- */
  // a carta entra girando: vento subindo
  bomba: () => { ruido(0.75, 0.85, 1700, 80); tom(62, 0.6, "sawtooth", 0.16, 0, -25); toc(0.9, 260); },
  plantar: () => { toc(0.5, 500); tom(1800, 0.05, "square", 0.03, 0.06); tom(2100, 0.05, "square", 0.03, 0.12); },
  powerup: () => [784, 1047, 1319, 1760].forEach((f, i) => tom(f, 0.14, "square", 0.05, i * 0.05)),
  muralha: () => { ruido(0.45, 0.6, 400, 60); toc(1, 240); setTimeout(() => toc(0.8, 200), 120); },
  chutar: () => { toc(0.7, 1200); tom(500, 0.18, "triangle", 0.06, 0.02, 600); },
  carta: () => { ruido(0.45, 0.22, 300, 3200); tom(220, 0.4, "triangle", 0.05, 0.05, 440); },
  // a carta vira: estalo + brilho mágico subindo
  virarCarta: () => { toc(0.7, 2600); [784, 1047, 1319, 1760, 2093].forEach((f, i) => tom(f, 0.2, "triangle", 0.06, 0.04 + i * 0.05, 90)); },

  /* ----- Perfil e loja ----- */
  // "plim" de moeda: duas notas agudas bem rápidas
  moeda: () => { tom(1568, 0.08, "square", 0.05); tom(2093, 0.16, "square", 0.05, 0.07); },
  // compra: caixa registradora + brilho subindo
  compra: () => { toc(0.4, 2400); [988, 1319, 1760, 2349].forEach((f, i) => tom(f, 0.14, "triangle", 0.07, 0.05 + i * 0.05)); },
};

/** Ruído com filtro varrendo de "de" até "ate" Hz (golpes, explosões, vento). */
function ruido(dur = 0.2, vol = 0.4, de = 2000, ate = 400) {
  const a = audio(); if (!a) return;
  const t = a.currentTime;
  const buf = a.createBuffer(1, Math.ceil(a.sampleRate * dur), a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  const src = a.createBufferSource(); src.buffer = buf;
  const f = a.createBiquadFilter(); f.type = "bandpass"; f.Q.value = 0.8;
  f.frequency.setValueAtTime(de, t);
  f.frequency.exponentialRampToValueAtTime(Math.max(40, ate), t + dur);
  const g = a.createGain(); g.gain.value = vol;
  src.connect(f).connect(g).connect(a.destination);
  src.start(t);
}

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
