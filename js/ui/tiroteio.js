/**
 * tiroteio.js — Chess TPS: o duelo de tiro em 3D (Three.js, carregado só na
 * primeira vez que um tiroteio abre).
 *
 * Arena: cada lado tem 3 paredes. A peça fica atrás de uma delas (cover) e
 * troca de parede correndo — exposta no caminho. Para atirar ela precisa SAIR
 * do cover — e aí também pode levar tiro. Quem zerar a vida cai.
 * Atirar sem mirar: câmera por cima do ombro, com um pontinho no meio da tela.
 * Mirar: primeira pessoa, pela mira da arma (alça e massa, red dot, luneta…).
 * As paredes são grades de blocos: os tiros quebram e abrem brechas.
 *
 * Não decide nada do xadrez: devolve só a vida que sobrou de cada um.
 *
 *   const t = new Tiroteio({ duelo, lado, nivel });
 *   const r = await t.abrir();   // { hpAtacante, hpDefensor } ou null (fechado no meio)
 *   t.destruir();                // sair da partida no meio do tiroteio
 *
 * Online (rede): o adversário é outra pessoa em vez do bot. Cada aparelho roda
 * a própria peça e manda o que ela fez (rede.enviar); o que chega do outro vem
 * por t.receber(msg). Quem atira detecta o acerto; o host (dueloSala.js) é o
 * juiz da vida, do relógio e do fim. As duas arenas são a mesma vista do outro
 * lado: o que um manda tem o z trocado de sinal (espelho) no outro.
 *
 * Controles
 *   Celular: botões de parede (◀ ● ▶), MIRAR (toque liga/desliga a mira pela arma),
 *            arrastar a tela para mirar, ATIRAR (segurar continua atirando; arrastar nele mira).
 *   PC: A/S/D ou ←/→ trocam de parede · segurar botão direito (ou Espaço) = mirar ·
 *       botão esquerdo = atirar · R = recarregar.
 */
import { estaMudo } from "./som.js";
import { tocarBatalha, pararMusica } from "./musica.js";
import { nomeUnidade } from "./telaBatalha.js";
import { ARMAS, REGRAS_TPS as RT, IA_TPS } from "../regras/tpsDados.js";

let THREE = null;
async function carregarThree() {
  THREE ||= await import("../../vendor/three.min.js");
  return THREE;
}

/* ------------------------------------------------------------- arena */
const XS = [-5, 0, 5];                 // posição das 3 paredes (x)
const Z_PAREDE = 8.5;                  // linha das paredes (o inimigo usa -Z_PAREDE)
const ATRAS = 1.0;                     // a peça fica a 1 m atrás da parede
const PAREDE = { larg: 2.5, alt: 2.6, prof: 0.6 };
const ESPIAR = [1, 1, -1];             // para que lado sai de cada parede (as de fora saem para o meio)
const DIST_ESPIAR = 1.85;
const VEL_CORRIDA = 6.5, VEL_ESPIAR = 7.5;
const ALTURA = { p: 1.35, n: 1.65, b: 1.8, r: 1.6, q: 1.95, k: 2.1 };
const COR_PECA = { brancas: 0xf1e8d4, pretas: 0x2c2c38 };
const COR_DETALHE = { brancas: 0xd9a531, pretas: 0x8e6cf0 };
const COR_PAREDE = 0x6c6f86;

const rnd = (a, b) => a + Math.random() * (b - a);
const limitar = (v, a, b) => Math.max(a, Math.min(b, v));
const oposta = (c) => (c === "brancas" ? "pretas" : "brancas");
/** Vetor ↔ lista de números para a rede; espelho = como o outro aparelho vê (z trocado). */
const vet = (v, casas = 2) => [v.x, v.y, v.z].map((n) => Math.round(n * 10 ** casas) / 10 ** casas);
const espelho = (a) => new THREE.Vector3(Number(a[0]) || 0, Number(a[1]) || 0, -(Number(a[2]) || 0));
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/* ------------------------------------------------------------- som (Web Audio próprio, respeita o mudo) */
let audioCtx = null;
function audio() {
  if (estaMudo()) return null;
  if (!audioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    audioCtx = new AC();
  }
  if (audioCtx.state === "suspended") audioCtx.resume();
  return audioCtx;
}
/** Estampido: ruído filtrado com envelope (grave = arma pesada). */
function somRuido({ dur = 0.15, freq = 1800, vol = 0.35, q = 0.8, atraso = 0, tipo = "lowpass" } = {}) {
  const a = audio(); if (!a) return;
  const t = a.currentTime + atraso;
  const n = Math.floor(a.sampleRate * dur);
  const buf = a.createBuffer(1, n, a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 2;
  const src = a.createBufferSource(); src.buffer = buf;
  const f = a.createBiquadFilter(); f.type = tipo; f.frequency.value = freq; f.Q.value = q;
  const g = a.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(f).connect(g).connect(a.destination);
  src.start(t);
}
function somTom(freq, dur = 0.08, vol = 0.15, tipo = "square", atraso = 0) {
  const a = audio(); if (!a) return;
  const t = a.currentTime + atraso;
  const o = a.createOscillator(), g = a.createGain();
  o.type = tipo; o.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur + 0.02);
}
/* Sons gravados (CC0, assets/tps/sons — créditos em assets/tps/CREDITOS.md).
   Se não carregarem, cada som cai no sintetizado logo abaixo. */
const NOMES_SONS = ["tiro-p", "tiro-n", "tiro-b", "tiro-r", "tiro-q", "tiro-k", "explosao", "recarga", "vazio", "quebra", "zunido"];
const SONS = new Map();     // nome → AudioBuffer
let sonsPedidos = null;
function carregarSons() {
  sonsPedidos ||= (async () => {
    const AC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!AC) return;
    const dec = new AC(1, 1, 44100); // AudioBuffer serve para qualquer contexto
    await Promise.all(NOMES_SONS.map(async (n) => {
      try {
        const r = await fetch(new URL(`../../assets/tps/sons/${n}.wav`, import.meta.url));
        if (!r.ok) return;
        const dados = await r.arrayBuffer();
        SONS.set(n, await new Promise((ok, erro) => { const p = dec.decodeAudioData(dados, ok, erro); p?.then?.(ok, erro); }));
      } catch { /* fica o sintetizado */ }
    }));
  })();
  return sonsPedidos;
}
let vozes = 0;
/** Toca um som gravado. Devolve false se não tem (aí quem chamou usa o sintetizado). */
function tocar(nome, { vol = 1, taxa = 1, abafado = false } = {}) {
  const buf = SONS.get(nome);
  if (!buf) return false;
  const a = audio();
  if (!a) return true; // mudo
  if (vozes > 14) return true;
  const src = a.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = taxa * rnd(0.95, 1.05);
  const g = a.createGain(); g.gain.value = vol;
  let fim = g;
  src.connect(g);
  if (abafado) { // longe (tiro do inimigo): tira o agudo
    const f = a.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 1700;
    g.connect(f); fim = f;
  }
  fim.connect(a.destination);
  vozes++;
  src.onended = () => { vozes--; };
  src.start();
  return true;
}

const SOM_SINTETIZADO = {
  p: () => somRuido({ dur: 0.14, freq: 2600, vol: 0.32 }),
  n: () => { somRuido({ dur: 0.32, freq: 1100, vol: 0.5 }); somRuido({ dur: 0.1, freq: 3500, vol: 0.2 }); },
  b: () => { somRuido({ dur: 0.45, freq: 1500, vol: 0.5 }); somTom(90, 0.25, 0.25, "sine"); },
  r: () => { somRuido({ dur: 0.5, freq: 600, vol: 0.35 }); somTom(160, 0.4, 0.12, "sawtooth"); },
  q: () => somRuido({ dur: 0.09, freq: 2900, vol: 0.26 }),
  k: () => { somRuido({ dur: 0.22, freq: 2000, vol: 0.45 }); somTom(140, 0.15, 0.15, "sine"); },
};
/** Volume de cada tiro gravado (o fuzil atira muito: mais baixo). */
const VOL_TIRO = { p: 0.7, n: 0.85, b: 0.9, r: 0.85, q: 0.5, k: 0.85 };
const SOM_ARMA = Object.fromEntries(Object.keys(SOM_SINTETIZADO).map((t) => [t, () => tocar(`tiro-${t}`, { vol: VOL_TIRO[t] }) || SOM_SINTETIZADO[t]()]));
const somDistante = (tipo) => { // tiro do inimigo: mais baixo e abafado
  if (tocar(`tiro-${tipo}`, { vol: VOL_TIRO[tipo] * 0.55, abafado: true })) return;
  const vol = tipo === "q" ? 0.13 : 0.2;
  somRuido({ dur: tipo === "n" || tipo === "b" ? 0.3 : 0.12, freq: tipo === "r" ? 500 : 1300, vol });
};
const somExplosao = () => { if (tocar("explosao", { vol: 0.95 })) return; somRuido({ dur: 0.9, freq: 420, vol: 0.7, q: 0.5 }); somTom(55, 0.6, 0.35, "sine"); };
const somQuebra = () => tocar("quebra", { vol: 0.45, taxa: rnd(0.9, 1.25) }) || somRuido({ dur: 0.25, freq: 900, vol: 0.25 });
const somZunido = () => tocar("zunido", { vol: 0.5 }) || somTom(rnd(2400, 3200), 0.05, 0.05, "sine");
const somAcerto = (cabeca) => { somTom(cabeca ? 1650 : 1150, 0.06, 0.12, "triangle"); if (cabeca) somTom(2200, 0.08, 0.1, "triangle", 0.05); };
const somDor = () => { somRuido({ dur: 0.18, freq: 500, vol: 0.35 }); somTom(120, 0.15, 0.12, "sine"); };
const somRecarga = () => { if (tocar("recarga", { vol: 0.7 })) return; somTom(700, 0.04, 0.1, "square"); somTom(500, 0.05, 0.1, "square", 0.25); somTom(900, 0.04, 0.12, "square", 0.5); };
const somVazio = () => tocar("vazio", { vol: 0.7 }) || somTom(1800, 0.03, 0.08, "square");
const somBip = (agudo) => somTom(agudo ? 1320 : 660, agudo ? 0.35 : 0.15, 0.18, "sine");

/* ------------------------------------------------------------- modelos low-poly */

/** Perfil (raio em m, altura em fração) de cada peça para o torno (LatheGeometry). */
const PERFIS = {
  p: [[0, 0], [0.5, 0], [0.5, 0.08], [0.36, 0.14], [0.24, 0.24], [0.17, 0.56], [0.3, 0.62], [0.18, 0.66], [0.28, 0.76], [0.29, 0.86], [0.2, 0.96], [0, 1]],
  n: [[0, 0], [0.52, 0], [0.52, 0.07], [0.38, 0.12], [0.3, 0.2], [0.26, 0.42], [0.34, 0.46], [0, 0.46]],
  b: [[0, 0], [0.5, 0], [0.5, 0.07], [0.34, 0.12], [0.2, 0.3], [0.16, 0.58], [0.3, 0.63], [0.17, 0.67], [0.27, 0.8], [0.18, 0.92], [0.07, 0.95], [0.1, 0.98], [0, 1]],
  r: [[0, 0], [0.56, 0], [0.56, 0.08], [0.42, 0.14], [0.34, 0.24], [0.33, 0.72], [0.46, 0.78], [0.46, 0.9], [0, 0.9]],
  q: [[0, 0], [0.54, 0], [0.54, 0.07], [0.38, 0.12], [0.22, 0.3], [0.17, 0.62], [0.32, 0.67], [0.19, 0.71], [0.3, 0.86], [0.34, 0.9], [0, 0.9]],
  k: [[0, 0], [0.56, 0], [0.56, 0.07], [0.4, 0.12], [0.23, 0.3], [0.18, 0.6], [0.33, 0.65], [0.2, 0.69], [0.3, 0.82], [0.32, 0.86], [0, 0.86]],
};

/** Mira de cada arma ao mirar em primeira pessoa (desenho no CSS). */
const MIRA_ARMA = { p: "mira-ferro", k: "mira-ferro", n: "mira-conta", r: "mira-verde", q: "mira-red", b: "mira-luneta" };

function material(cor, extra = {}) {
  return new THREE.MeshStandardMaterial({ color: cor, roughness: 0.55, metalness: 0.08, flatShading: true, ...extra });
}

/*
 * Modelos 3D das armas (CC0, assets/tps/armas — créditos em assets/tps/CREDITOS.md).
 * Cada um é girado para o cano apontar para -z, escalado para "comp" metros e
 * posto com a boca do cano em (0, 0.03, boca) — o mesmo lugar das armas feitas
 * à mão (criarArmaSimples), que continuam valendo se o arquivo não carregar.
 */
const MODELO_ARMA = {
  p: { arq: "pistola",  girar: Math.PI / 2, comp: 0.42, boca: -0.3 },
  k: { arq: "revolver", girar: Math.PI / 2, comp: 0.6,  boca: -0.48, ouro: true },
  n: { arq: "escopeta", girar: Math.PI / 2, comp: 0.95, boca: -0.73 },
  b: { arq: "rifle",    girar: Math.PI / 2, comp: 1.25, boca: -0.95 },
  q: { arq: "fuzil",    girar: Math.PI / 2, comp: 1.0,  boca: -0.72 },
  r: { arq: "bazuca",   girar: 0,           comp: 1.15, boca: -0.72 },
};
/** Onde a arma fica na frente da câmera ao mirar (x, y, z): centrada, logo abaixo da mira. */
const POSE_MIRA = {
  p: [0, -0.105, -0.62], k: [0, -0.1, -0.66], n: [0, -0.07, -0.62],
  q: [0, -0.2, -0.62], r: [0.15, -0.2, -0.5], b: [0.07, -0.21, -0.46],
};
const MODELOS = new Map(); // tipo → Group pronto (molde: cada uso é um clone)

async function carregarModelos(tipos) {
  if (!THREE.GLTFLoader) return;
  const loader = new THREE.GLTFLoader();
  await Promise.all([...new Set(tipos)].filter((t) => MODELO_ARMA[t] && !MODELOS.has(t)).map(async (t) => {
    try {
      const gltf = await loader.loadAsync(new URL(`../../assets/tps/armas/${MODELO_ARMA[t].arq}.glb`, import.meta.url).href);
      MODELOS.set(t, prepararModelo(gltf.scene, MODELO_ARMA[t]));
    } catch (e) { console.warn("[tiroteio] modelo", t, e); }
  }));
}

function prepararModelo(cena, cfg) {
  const dentro = new THREE.Group();
  dentro.add(cena);
  dentro.rotation.y = cfg.girar;
  const molde = new THREE.Group();
  molde.add(dentro);
  molde.updateMatrixWorld(true);
  let caixa = new THREE.Box3().setFromObject(molde);
  dentro.scale.setScalar(cfg.comp / (caixa.max.z - caixa.min.z));
  molde.updateMatrixWorld(true);
  caixa = new THREE.Box3().setFromObject(molde);
  // altura do cano: média dos vértices bem na ponta da frente
  const v = new THREE.Vector3();
  let soma = 0, n = 0;
  cena.traverse((o) => {
    if (!o.isMesh) return;
    const pos = o.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
      if (v.z < caixa.min.z + cfg.comp * 0.03) { soma += v.y; n++; }
    }
    // dourado (revolver do rei): tudo que não é madeira vira ouro
    const mats = [].concat(o.material).map((m) => {
      const m2 = m.clone();
      if (cfg.ouro && !/wood/i.test(m.name)) { m2.color.set(0xd8a62a); m2.metalness = 0.75; m2.roughness = 0.32; }
      return m2;
    });
    o.material = Array.isArray(o.material) ? mats : mats[0];
  });
  const yCano = n ? soma / n : (caixa.min.y + caixa.max.y) / 2;
  dentro.position.set(-(caixa.min.x + caixa.max.x) / 2, 0.03 - yCano, cfg.boca - caixa.min.z);
  molde.traverse((o) => { o.userData.molde = true; });
  return molde;
}

/** Arma (aponta para -z). Devolve { grupo, boca } (boca = ponto do cano, local). */
function criarArma(tipo) {
  const molde = MODELOS.get(tipo);
  if (!molde) return criarArmaSimples(tipo);
  const g = molde.clone(true);
  return { grupo: g, boca: new THREE.Vector3(0, 0.03, MODELO_ARMA[tipo].boca) };
}

/** Arma low-poly feita à mão (reserva se o modelo não carregar). */
function criarArmaSimples(tipo) {
  const g = new THREE.Group();
  const metal = material(tipo === "k" ? 0xd8a62a : 0x2a2d36, { metalness: tipo === "k" ? 0.7 : 0.4, roughness: 0.4 });
  const madeira = material(0x7a4a26);
  const caixa = (w, h, d, x, y, z, m = metal) => { const me = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); me.position.set(x, y, z); g.add(me); return me; };
  const tubo = (r, comp, x, y, z, m = metal) => {
    const me = new THREE.Mesh(new THREE.CylinderGeometry(r, r, comp, 8), m);
    me.rotation.x = Math.PI / 2; me.position.set(x, y, z); g.add(me); return me;
  };
  let boca = -0.5;
  if (tipo === "p") { caixa(0.08, 0.1, 0.32, 0, 0, -0.12); caixa(0.07, 0.16, 0.08, 0, -0.1, 0); boca = -0.3; }
  else if (tipo === "n") { tubo(0.035, 0.75, -0.035, 0.02, -0.35); tubo(0.035, 0.75, 0.035, 0.02, -0.35); caixa(0.12, 0.12, 0.3, 0, -0.02, 0.12, madeira); boca = -0.73; }
  else if (tipo === "b") { tubo(0.025, 1.0, 0, 0.03, -0.45); caixa(0.09, 0.12, 0.45, 0, 0, 0.12, madeira); tubo(0.045, 0.3, 0, 0.12, -0.05); boca = -0.95; }
  else if (tipo === "r") { tubo(0.1, 1.0, 0, 0.05, -0.2, material(0x4b5d3a)); caixa(0.06, 0.16, 0.08, 0, -0.08, 0.05); boca = -0.72; }
  else if (tipo === "q") { caixa(0.08, 0.12, 0.6, 0, 0, -0.18); tubo(0.022, 0.25, 0, 0.02, -0.6); caixa(0.06, 0.18, 0.08, 0, -0.13, -0.15); caixa(0.07, 0.1, 0.22, 0, -0.02, 0.2); boca = -0.72; }
  else { tubo(0.035, 0.45, 0, 0.03, -0.25); caixa(0.1, 0.12, 0.14, 0, 0, 0); caixa(0.07, 0.16, 0.08, 0, -0.12, 0.06, madeira); boca = -0.48; }
  return { grupo: g, boca: new THREE.Vector3(0, 0.03, boca) };
}

/** Peça de xadrez com arma na "mão". Olha para -z. */
function criarPeca(tipo, cor) {
  const h = ALTURA[tipo];
  const grupo = new THREE.Group();
  const corpoMat = material(COR_PECA[cor]);
  const detalhe = material(COR_DETALHE[cor], { metalness: 0.5, roughness: 0.35 });
  const pontos = PERFIS[tipo].map(([r, y]) => new THREE.Vector2(r, y * h));
  const corpo = new THREE.Mesh(new THREE.LatheGeometry(pontos, 14), corpoMat);
  grupo.add(corpo);
  const anel = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.05, 6, 16), detalhe);
  anel.rotation.x = Math.PI / 2; anel.position.y = 0.12 * h; grupo.add(anel);
  const add = (geo, m, x, y, z) => { const me = new THREE.Mesh(geo, m); me.position.set(x, y, z); grupo.add(me); return me; };
  if (tipo === "n") { // cabeça do cavalo
    const pescoco = add(new THREE.BoxGeometry(0.42, 0.62, 0.5), corpoMat, 0, 0.62 * h, 0.05);
    pescoco.rotation.x = 0.25;
    const cabeca = add(new THREE.BoxGeometry(0.38, 0.32, 0.72), corpoMat, 0, 0.86 * h, -0.2);
    cabeca.rotation.x = -0.35;
    add(new THREE.BoxGeometry(0.1, 0.2, 0.1), corpoMat, 0.12, 1.0 * h, 0.08);
    add(new THREE.BoxGeometry(0.1, 0.2, 0.1), corpoMat, -0.12, 1.0 * h, 0.08);
    add(new THREE.BoxGeometry(0.08, 0.5, 0.12), detalhe, 0, 0.78 * h, 0.3); // crina
  } else if (tipo === "r") { // ameias
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      add(new THREE.BoxGeometry(0.22, 0.18, 0.22), corpoMat, Math.cos(a) * 0.34, 0.95 * h, Math.sin(a) * 0.34);
    }
  } else if (tipo === "q") { // coroa
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      add(new THREE.SphereGeometry(0.07, 6, 4), detalhe, Math.cos(a) * 0.3, 0.95 * h, Math.sin(a) * 0.3);
    }
    add(new THREE.SphereGeometry(0.1, 8, 6), detalhe, 0, 0.97 * h, 0);
  } else if (tipo === "k") { // cruz
    add(new THREE.BoxGeometry(0.09, 0.32, 0.09), detalhe, 0, 1.0 * h, 0);
    add(new THREE.BoxGeometry(0.28, 0.09, 0.09), detalhe, 0, 1.03 * h, 0);
  } else if (tipo === "b") {
    add(new THREE.SphereGeometry(0.08, 6, 4), detalhe, 0, 1.0 * h, 0);
  }
  // olhos (para dar vida e mostrar para onde olha)
  const olho = new THREE.MeshBasicMaterial({ color: cor === "brancas" ? 0x1a1a24 : 0xf5f0ff });
  const yo = (tipo === "n" ? 0.88 : tipo === "r" ? 0.8 : tipo === "p" ? 0.82 : 0.76) * h;
  const zo = tipo === "n" ? -0.48 : -0.27;
  add(new THREE.SphereGeometry(0.045, 6, 4), olho, 0.1, yo, zo);
  add(new THREE.SphereGeometry(0.045, 6, 4), olho, -0.1, yo, zo);
  // arma na mão (lado direito)
  const arma = criarArma(tipo);
  arma.grupo.position.set(0.42, 0.52 * h, -0.28);
  arma.grupo.scale.setScalar(1.5); // maior que o real: lê melhor de longe
  grupo.add(arma.grupo);
  // sombra falsa
  const sombra = new THREE.Mesh(new THREE.CircleGeometry(0.62, 16), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false }));
  sombra.rotation.x = -Math.PI / 2; sombra.position.y = 0.02; grupo.add(sombra);
  grupo.userData = { altura: h, arma, sombra };
  return grupo;
}

/** Textura de tabuleiro para o chão. */
function texturaXadrez() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const x = c.getContext("2d");
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    x.fillStyle = (i + j) % 2 ? "#3a3550" : "#a99a7c";
    x.fillRect(i * 32, j * 32, 32, 32);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(6, 8);
  t.magFilter = THREE.NearestFilter;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* ================================================================== tela */

export class Tiroteio {
  /**
   * @param {object} o
   * @param {object} o.duelo   regras.duelo(estado): { id, atacante, a:{tipo,cor,hp,hpMax}, b:{...} }
   * @param {string} o.lado    a cor de quem joga neste aparelho (o outro é o bot)
   * @param {string} [o.nivel] nível do bot (IA_TPS)
   */
  constructor({ duelo, lado, nivel = "medio", rede = null, nomeEle = "" }) {
    this.duelo = duelo;
    this.lado = lado;
    this.ia = IA_TPS[nivel] || IA_TPS.medio;
    this.rede = rede;          // online: { enviar(msg) } — o adversário é gente, não o bot
    this.nomeEle = nomeEle;
    this.filaRede = [];        // mensagens que chegaram enquanto o 3D carregava
    this.vivo = false;
  }

  get aberto() { return this.vivo; }

  async abrir() {
    this.montarDom();
    try {
      await carregarThree();
      const espera = new Promise((r) => setTimeout(r, 6000));
      await Promise.race([Promise.all([carregarModelos([this.fichaEu.tipo, this.fichaEle.tipo]), carregarSons()]), espera]);
    } catch (e) {
      console.error("[tiroteio] Three.js", e);
      this.dom.querySelector(".tt-carregando").textContent = "Não foi possível carregar o 3D neste aparelho 😢";
      if (this.rede) this.enviarRede({ k: "semTela" }); // o host decide na sorte
      await new Promise((r) => setTimeout(r, 1800));
      if (this.rede) { this.desmontarDom(); return null; }
      return this.encerrarSemTiroteio();
    }
    if (!this.dom) return null; // fechado enquanto carregava
    return new Promise((ok) => {
      this.resolver = ok;
      this.montarCena();
      this.ligarControles();
      this.vivo = true;
      this.ultimo = performance.now();
      this.loop = requestAnimationFrame((t) => this.quadro(t));
      if (!this.rede) { this.intro(); return; }
      // online: avisa que carregou e espera o host mandar começar (os dois juntos)
      this.$(".tt-carregando").textContent = "Esperando o adversário carregar…";
      this.enviarRede({ k: "pronto" });
      this.timerRede = setInterval(() => this.enviarPos(true), 1500);
      for (const m of this.filaRede.splice(0)) this.receber(m);
    });
  }

  /** WebGL indisponível: decide no "cara ou coroa" ponderado pela vida, para a partida seguir. */
  encerrarSemTiroteio() {
    const d = this.duelo;
    const chanceA = d.a.hp / (d.a.hp + d.b.hp);
    const venceA = Math.random() < chanceA;
    this.desmontarDom();
    return { hpAtacante: venceA ? Math.max(1, Math.round(d.a.hp * 0.5)) : 0, hpDefensor: venceA ? 0 : Math.max(1, Math.round(d.b.hp * 0.5)) };
  }

  /** Fecha na hora (saiu da partida). A promessa de abrir() resolve com null. */
  destruir() {
    this.finalizar(null);
  }

  /* =========================================================== DOM / HUD */

  montarDom() {
    const d = this.duelo;
    const eu = d.a.cor === this.lado ? d.a : d.b;
    const ele = eu === d.a ? d.b : d.a;
    this.fichaEu = eu; this.fichaEle = ele;
    const arma = ARMAS[eu.tipo], armaEle = ARMAS[ele.tipo];
    const raiz = document.createElement("div");
    raiz.className = "tiroteio";
    raiz.setAttribute("role", "dialog");
    raiz.setAttribute("aria-label", "Tiroteio");
    raiz.innerHTML = `
      <div class="tt-canvas"></div>
      <div class="tt-vinheta"></div>
      <div class="tt-topo">
        <div class="tt-vida eu"><span class="tt-nome">${esc(nomeUnidade(eu.tipo, eu.cor))} <small>(você)</small></span><i><b></b></i><em></em></div>
        <div class="tt-tempo">${RT.TEMPO}</div>
        <div class="tt-vida ele"><span class="tt-nome">${esc(nomeUnidade(ele.tipo, ele.cor))} <small>${this.nomeEle ? `👤 ${esc(this.nomeEle)} · ` : ""}${armaEle.icone} ${esc(armaEle.nome)}</small></span><i><b></b></i><em></em></div>
      </div>
      <div class="tt-ponto"></div>
      <div class="tt-mira ${MIRA_ARMA[eu.tipo]}"><i></i><i></i><i></i><i></i><i></i></div>
      <div class="tt-marca"></div>
      <div class="tt-numeros"></div>
      <div class="tt-aviso" hidden></div>
      <div class="tt-controles">
        <div class="tt-esquerda">
          <button class="tt-btn tt-mirar" data-acao="mirar">🎯<span>MIRAR</span></button>
          <div class="tt-paredes">
            <button class="tt-btn tt-parede" data-parede="0" aria-label="Parede da esquerda">◀</button>
            <button class="tt-btn tt-parede" data-parede="1" aria-label="Parede do meio">●</button>
            <button class="tt-btn tt-parede" data-parede="2" aria-label="Parede da direita">▶</button>
          </div>
        </div>
        <div class="tt-direita">
          <div class="tt-municao"><b></b><small>${arma.icone} ${esc(arma.nome)}</small></div>
          <button class="tt-btn tt-recarregar" data-acao="recarregar" aria-label="Recarregar">🔄</button>
          <button class="tt-btn tt-atirar" data-acao="atirar">💥<span>ATIRAR</span></button>
        </div>
      </div>
      <p class="tt-dica">A/S/D ou ←/→: paredes · segure o botão direito (ou Espaço) para mirar · clique esquerdo: atirar · R: recarregar</p>
      <div class="tt-intro">
        <small>🔫 TIROTEIO</small>
        <div class="tt-versus">
          <div><b>${esc(nomeUnidade(eu.tipo, eu.cor))}</b><span>${arma.icone} ${esc(arma.nome)}</span></div>
          <em>VS</em>
          <div><b>${esc(nomeUnidade(ele.tipo, ele.cor))}</b><span>${armaEle.icone} ${esc(armaEle.nome)}</span>${this.nomeEle ? `<span>👤 ${esc(this.nomeEle)}</span>` : ""}</div>
        </div>
        <p class="tt-contagem"></p>
        <p class="tt-carregando">Carregando a arena…</p>
      </div>
      <div class="tt-final" hidden></div>`;
    document.body.appendChild(raiz);
    document.body.classList.add("em-batalha", "em-tiroteio");
    this.dom = raiz;
    pararMusica(300);
    tocarBatalha("tps");
  }

  desmontarDom() {
    this.dom?.remove();
    this.dom = null;
    document.body.classList.remove("em-batalha", "em-tiroteio");
  }

  $(sel) { return this.dom.querySelector(sel); }

  /* =========================================================== cena */

  montarCena() {
    const leve = document.documentElement.classList.contains("leve");
    const celular = matchMedia("(pointer: coarse)").matches;
    const renderer = new THREE.WebGLRenderer({ antialias: !celular && !leve, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, leve ? 1 : celular ? 1.5 : 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.$(".tt-canvas").appendChild(renderer.domElement);
    this.renderer = renderer;

    const cena = new THREE.Scene();
    cena.background = new THREE.Color(0x1b1a33);
    cena.fog = new THREE.Fog(0x1b1a33, 22, 60);
    this.cena = cena;
    this.camera = new THREE.PerspectiveCamera(60, 1, 0.05, 120);
    cena.add(this.camera);

    cena.add(new THREE.HemisphereLight(0xb9c4ff, 0x3a2d22, 1.4));
    const sol = new THREE.DirectionalLight(0xffe2b8, 2.2);
    sol.position.set(6, 14, 4);
    cena.add(sol);

    // chão de tabuleiro + borda escura
    const chao = new THREE.Mesh(new THREE.PlaneGeometry(24, 32), new THREE.MeshStandardMaterial({ map: texturaXadrez(), roughness: 0.9 }));
    chao.rotation.x = -Math.PI / 2;
    cena.add(chao);
    const fora = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardMaterial({ color: 0x15142a, roughness: 1 }));
    fora.rotation.x = -Math.PI / 2; fora.position.y = -0.02;
    cena.add(fora);
    this.chao = chao;

    // colunas e pedras de enfeite (dão profundidade)
    const pedra = material(0x4d4f66);
    for (let i = 0; i < 10; i++) {
      const lado = i % 2 ? 1 : -1;
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.65, rnd(3, 6), 7), pedra);
      col.position.set(lado * rnd(13, 17), 1.5, rnd(-18, 18));
      cena.add(col);
    }
    // estrelas
    const pos = [];
    for (let i = 0; i < 260; i++) {
      const a = Math.random() * Math.PI * 2, e = rnd(0.15, 1.2), r = 80;
      pos.push(Math.cos(a) * Math.cos(e) * r, Math.sin(e) * r, Math.sin(a) * Math.cos(e) * r);
    }
    const gEst = new THREE.BufferGeometry(); gEst.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    cena.add(new THREE.Points(gEst, new THREE.PointsMaterial({ color: 0xffffff, size: 0.35, fog: false })));

    // paredes: 3 de cada lado, cada uma uma grade de blocos que os tiros vão quebrando
    this.paredes = [];
    const COLS = RT.PAREDE_COLUNAS, LINS = RT.PAREDE_LINHAS;
    const bl = PAREDE.larg / COLS, ba = PAREDE.alt / LINS;
    const gBloco = new THREE.BoxGeometry(bl - 0.025, ba - 0.025, PAREDE.prof);
    const gFaixa = new THREE.BoxGeometry(bl + 0.02, 0.16, PAREDE.prof + 0.1);
    // tons do bloco conforme apanha (inteiro → rachado → quase caindo)
    this.matBloco = [material(COR_PAREDE), material(0x585b70), material(0x3f4152)];
    // blocos do meio: os que cobrem a peça escondida atrás
    const meio = (c) => Math.abs(c - (COLS - 1) / 2) <= 1;
    for (const lado of [1, -1]) {
      const matFaixa = material(lado === 1 ? COR_DETALHE[this.lado] : COR_DETALHE[oposta(this.lado)], { metalness: 0.4 });
      XS.forEach((x, i) => {
        const g = new THREE.Group();
        g.position.set(x, 0, lado * Z_PAREDE);
        const p = { grupo: g, lado, i, x, blocos: [], todos: [], protege: 1, avisou: false };
        for (let c = 0; c < COLS; c++) {
          for (let l = 0; l < LINS; l++) {
            const m = new THREE.Mesh(gBloco, this.matBloco[0]);
            m.position.set(-PAREDE.larg / 2 + bl * (c + 0.5), ba * (l + 0.5), 0);
            if (l === LINS - 1) {
              const f = new THREE.Mesh(gFaixa, matFaixa);
              f.position.y = ba / 2;
              m.add(f);
            }
            const b = { mesh: m, parede: p, vida: RT.BLOCO_VIDA, meio: meio(c), id: p.todos.length };
            m.userData.bloco = b;
            p.blocos.push(b);
            p.todos.push(b);
            g.add(m);
          }
        }
        p.nMeio = p.blocos.filter((b) => b.meio).length;
        cena.add(g);
        this.paredes.push(p);
      });
    }

    // os dois combatentes
    const novo = (ficha, meu) => {
      const mesh = criarPeca(ficha.tipo, ficha.cor);
      const z = meu ? Z_PAREDE + ATRAS : -(Z_PAREDE + ATRAS);
      const parede = 1;
      mesh.position.set(XS[parede], 0, z);
      if (!meu) mesh.rotation.y = Math.PI;
      cena.add(mesh);
      const arma = ARMAS[ficha.tipo];
      const c = {
        ficha, meu, mesh, arma, tipo: ficha.tipo, cor: ficha.cor,
        hp: ficha.hp, hpMax: ficha.hpMax, altura: mesh.userData.altura,
        parede, x: XS[parede], z, lado: meu ? 1 : -1,
        correndo: false, espiar: false, progresso: 0, // 0 = no cover, 1 = todo para fora
        municao: arma.pente, recarregando: 0, espera: 0, caiu: 0,
      };
      mesh.traverse((o) => { o.userData.dono = c; });
      return c;
    };
    this.eu = novo(this.fichaEu, true);
    this.ele = novo(this.fichaEle, false);
    this.hpTela = { eu: this.eu.hp, ele: this.ele.hp };

    // marcador em cima do inimigo (aparece por cima das paredes: você sabe onde ele está)
    const marca = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0),
      new THREE.MeshBasicMaterial({ color: 0xff4d6d, depthTest: false, transparent: true, opacity: 0.9 }));
    marca.scale.y = 1.4;
    marca.renderOrder = 10;
    cena.add(marca);
    this.marcaInimigo = marca;

    // arma em primeira pessoa (presa na câmera)
    const vm = criarArma(this.eu.tipo);
    vm.grupo.scale.setScalar(1.25);
    vm.grupo.position.set(0.24, -0.24, -0.5);
    vm.grupo.visible = false;
    this.camera.add(vm.grupo);
    this.viewmodel = vm;
    this.coice = 0;

    // estado do jogo
    this.raycaster = new THREE.Raycaster();
    this.tempo = RT.TEMPO;
    this.fase = "intro";   // intro → luta → fim
    this.yaw = 0; this.pitch = 0; this.baseAlvo = new THREE.Vector3();
    this.fp = 0;           // 0 = terceira pessoa, 1 = primeira pessoa (mirando pela arma)
    this.ombro = 0;        // 0 = vista do cover, 1 = por cima do ombro (atirando sem mirar)
    this.ads = false;      // mirando pela arma (botão MIRAR / botão direito / Espaço)
    this.atirando = false; // segurando o gatilho
    this.efeitos = [];     // traçantes, clarões, foguetes, partículas
    this.tremor = 0;
    this.botEstado = { modo: "cover", t: rnd(...this.ia.cover) * 0.6, viuDesde: null, danoNoEspiar: 0, alvoX: 0 };
    this.redimensionar();
    this.atualizarHud(true);
    this.posicionarCamera(1);
  }

  redimensionar = () => {
    if (!this.renderer) return;
    const caixa = this.$(".tt-canvas");
    const w = caixa.clientWidth || innerWidth, h = caixa.clientHeight || innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  };

  /** FOV vertical para manter ~72° de visão na horizontal (celular em pé enxerga bem). */
  fovPara(zoom = 1) {
    const hfov = (72 * Math.PI) / 180;
    const v = 2 * Math.atan(Math.tan(hfov / 2) / this.camera.aspect);
    return limitar((v * 180) / Math.PI, 50, 88) / zoom;
  }

  /* =========================================================== controles */

  ligarControles() {
    const raiz = this.dom;
    this.ptrArrasto = null;
    const botao = (sel, fn) => raiz.querySelectorAll(sel).forEach((b) => b.addEventListener("pointerdown", (e) => { e.preventDefault(); e.stopPropagation(); fn(e, b); }));

    botao(".tt-parede", (_e, b) => this.mudarParede(this.eu, +b.dataset.parede));
    botao(".tt-recarregar", () => this.recarregar(this.eu));

    // MIRAR (celular): toque liga a mira pela arma, outro toque desliga
    const mirar = raiz.querySelector(".tt-mirar");
    mirar.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      if (this.ads) this.soltarMira(); else this.entrarMira();
    });

    // ATIRAR: segurar sai do cover e atira (em terceira pessoa, se não estiver mirando);
    // arrastar o dedo em cima dele também mira
    const atirar = raiz.querySelector(".tt-atirar");
    atirar.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      atirar.setPointerCapture?.(e.pointerId);
      this.ptrArrasto = { id: e.pointerId, x: e.clientX, y: e.clientY };
      this.apertarGatilho();
    });
    const soltarAtirar = (e) => {
      if (this.ptrArrasto?.id === e.pointerId) this.ptrArrasto = null;
      this.soltarGatilho();
    };
    atirar.addEventListener("pointerup", soltarAtirar);
    atirar.addEventListener("pointercancel", soltarAtirar);

    // arrastar em qualquer lugar da tela = mirar; mouse: botão direito mira, esquerdo atira
    const tela = this.$(".tt-canvas");
    tela.addEventListener("contextmenu", (e) => e.preventDefault());
    tela.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse") {
        this.mouseNaTela = true;
        this.botoesMouse(e);
        return;
      }
      if (!this.ptrArrasto) this.ptrArrasto = { id: e.pointerId, x: e.clientX, y: e.clientY };
    });
    this.onMove = (e) => {
      if (e.pointerType === "mouse") {
        // apertar/soltar um botão com outro já apertado chega aqui (não em pointerdown/up)
        if (this.mouseNaTela) this.botoesMouse(e);
        if (!this.eu.espiar) return;
        const dx = document.pointerLockElement ? e.movementX : e.movementX || 0;
        const dy = document.pointerLockElement ? e.movementY : e.movementY || 0;
        this.girarMira(dx, dy, 0.0024);
        return;
      }
      const p = this.ptrArrasto;
      if (!p || p.id !== e.pointerId) return;
      this.girarMira(e.clientX - p.x, e.clientY - p.y, 0.0052);
      p.x = e.clientX; p.y = e.clientY;
    };
    this.onUp = (e) => {
      if (e.pointerType === "mouse") {
        if (this.mouseNaTela) this.botoesMouse(e);
        return;
      }
      if (this.ptrArrasto?.id === e.pointerId) this.ptrArrasto = null;
    };
    addEventListener("pointermove", this.onMove);
    addEventListener("pointerup", this.onUp);
    addEventListener("pointercancel", this.onUp);

    this.onKey = (e) => {
      if (e.repeat && e.type === "keydown") return;
      const desce = e.type === "keydown";
      const k = e.code;
      if (desce && (k === "KeyA" || k === "ArrowLeft")) this.mudarParede(this.eu, this.eu.parede - 1);
      else if (desce && (k === "KeyD" || k === "ArrowRight")) this.mudarParede(this.eu, this.eu.parede + 1);
      else if (desce && k === "KeyS") this.mudarParede(this.eu, 1);
      else if (desce && ["Digit1", "Digit2", "Digit3"].includes(k)) this.mudarParede(this.eu, +k.slice(-1) - 1);
      else if (desce && k === "KeyR") this.recarregar(this.eu);
      else if (k === "Space") { e.preventDefault(); if (desce) this.entrarMira(); else this.soltarMira(); }
      else if (k === "KeyF" || k === "Enter") { if (desce) this.apertarGatilho(); else this.soltarGatilho(); }
      else return;
      e.preventDefault();
    };
    addEventListener("keydown", this.onKey);
    addEventListener("keyup", this.onKey);
    addEventListener("resize", this.redimensionar);
    this.onVisivel = () => { this.ultimo = performance.now(); };
    document.addEventListener("visibilitychange", this.onVisivel);
  }

  /**
   * Mouse como FPS: segura o direito para mirar, clica o esquerdo para atirar.
   * Compara os botões apertados agora (e.buttons) com os de antes, porque o
   * navegador não dispara pointerdown para o segundo botão de um "acorde".
   */
  botoesMouse(e) {
    const agora = e.buttons ?? 0, antes = this.botoes || 0;
    this.botoes = agora;
    const ESQ = 1, DIR = 2;
    if ((agora & DIR) && !(antes & DIR)) { this.entrarMira(); this.travarPonteiro(); }
    if ((agora & ESQ) && !(antes & ESQ)) { this.travarPonteiro(); this.apertarGatilho(); }
    if (!(agora & ESQ) && (antes & ESQ)) this.soltarGatilho();
    if (!(agora & DIR) && (antes & DIR)) this.soltarMira();
    if (!agora) this.mouseNaTela = false;
  }

  desligarControles() {
    removeEventListener("pointermove", this.onMove);
    removeEventListener("pointerup", this.onUp);
    removeEventListener("pointercancel", this.onUp);
    removeEventListener("keydown", this.onKey);
    removeEventListener("keyup", this.onKey);
    removeEventListener("resize", this.redimensionar);
    document.removeEventListener("visibilitychange", this.onVisivel);
    this.soltarPonteiro();
  }

  travarPonteiro() {
    try { this.renderer?.domElement.requestPointerLock?.()?.catch?.(() => {}); } catch { /* sem pointer lock */ }
  }
  soltarPonteiro() {
    if (document.pointerLockElement) document.exitPointerLock?.();
  }

  /**
   * Apertou atirar. Se estava no cover, sai sozinho. Sem MIRAR a câmera fica
   * por cima do ombro (terceira pessoa, com o pontinho no meio da tela) e
   * segurando ele continua atirando. Toque rápido no cover: espera sair,
   * dá um tiro e volta.
   */
  apertarGatilho() {
    if (this.fase !== "luta") return;
    const c = this.eu;
    if (c.municao <= 0 && c.recarregando <= 0) { this.tentarAtirar(); return; } // vazio: clique + recarrega
    this.atirando = true;
    this.disparouNoAperto = false;
    this.expor();
    if (this.podeAtirar(c)) { this.tentarAtirar(); this.disparouNoAperto = true; }
  }
  soltarGatilho() {
    if (!this.atirando) return;
    this.atirando = false;
    // soltou antes de dar tempo de sair do cover: o tiro sai assim que der
    if (!this.disparouNoAperto && this.eu.espiar && this.eu.municao > 0) { this.tiroPendente = true; return; }
    this.voltarAoCover();
  }
  /** Sem mira e sem gatilho: volta para trás da parede (um tiquinho depois, para ver o tiro). */
  voltarAoCover() {
    clearTimeout(this.timerVolta);
    this.timerVolta = setTimeout(() => {
      if (this.vivo && !this.ads && !this.atirando && !this.tiroPendente) this.eu.espiar = false;
    }, 260);
  }

  /** Sai do cover apontando para o inimigo (se já não estava fora). */
  expor() {
    if (this.fase !== "luta" || this.eu.correndo || this.eu.caiu) return false;
    clearTimeout(this.timerVolta);
    if (!this.eu.espiar) {
      this.eu.espiar = true;
      // a mira começa no inimigo (ajuda no celular)
      this.baseAlvo.set(this.ele.x, this.ele.altura * 0.65, this.ele.z);
      this.yaw = 0; this.pitch = 0;
    }
    return true;
  }
  /** Mira pela arma (primeira pessoa). */
  entrarMira() {
    if (!this.expor()) return;
    this.ads = true;
    this.$(".tt-mirar")?.classList.add("ativa");
  }
  soltarMira() {
    if (!this.ads) return;
    this.ads = false;
    this.$(".tt-mirar")?.classList.remove("ativa");
    this.soltarPonteiro();
    if (!this.atirando) this.voltarAoCover();
  }

  girarMira(dx, dy, sens) {
    if (!this.eu.espiar) return;
    const z = this.eu.arma.zoom;
    this.yaw = limitar(this.yaw - (dx * sens) / z, -0.75, 0.75);
    this.pitch = limitar(this.pitch - (dy * sens) / z, -0.4, 0.45);
  }

  mudarParede(c, i) {
    if (this.fase === "fim" || c.caiu) return;
    i = limitar(i, 0, 2);
    if (i === c.parede && !c.correndo) return;
    c.parede = i;
    c.correndo = true;
    c.espiar = false;
    if (c.meu) { this.ads = false; this.atirando = false; this.tiroPendente = false; this.$(".tt-mirar")?.classList.remove("ativa"); }
    this.atualizarHud();
  }

  recarregar(c) {
    if (c.recarregando > 0 || c.municao === c.arma.pente) return;
    c.recarregando = c.arma.recarga;
    if (c.meu) { somRecarga(); this.atualizarHud(); }
  }

  /* =========================================================== tiros */

  /** Pode atirar: fora do cover o suficiente, com bala e sem esperar a cadência. */
  podeAtirar(c) {
    return this.fase === "luta" && !c.caiu && c.espiar && c.progresso > 0.82 && c.recarregando <= 0 && c.espera <= 0 && c.municao > 0;
  }

  tentarAtirar() {
    const c = this.eu;
    if (this.fase !== "luta") return;
    if (c.municao <= 0 && c.recarregando <= 0) { somVazio(); this.recarregar(c); return; }
    if (!this.podeAtirar(c)) return;
    c.espera = c.arma.cadencia;
    c.municao--;
    this.coice = 1;
    if (this.fp > 0.6) { const m = this.$(".tt-mira"); m.classList.remove("coice"); void m.offsetWidth; m.classList.add("coice"); }
    this.tremor = Math.max(this.tremor, c.tipo === "r" || c.tipo === "b" ? 0.5 : 0.18);
    SOM_ARMA[c.tipo]();
    const registro = this.registrar();
    // onde a mira (centro da tela) aponta: raio da câmera, sem contar as próprias paredes
    const cam = new THREE.Vector3(), olhar = new THREE.Vector3();
    this.camera.getWorldPosition(cam);
    this.camera.getWorldDirection(olhar);
    const alvo = this.raio(cam, olhar, c, 90, true)?.point || cam.clone().addScaledVector(olhar, 60);
    // o tiro sai dos olhos da peça em direção a esse ponto
    const primeira = this.fp > 0.6;
    const origem = primeira ? cam : new THREE.Vector3(c.x, c.altura * 0.86, c.z - 0.25);
    const frente = alvo.clone().sub(origem).normalize();
    const arma = primeira ? this.viewmodel : c.mesh.userData.arma;
    const boca = arma.grupo.localToWorld(arma.boca.clone());
    // sem mirar (do quadril) o tiro abre mais
    const abertura = c.arma.dispersao + (primeira ? 0 : c.arma.quadril);
    this.clarao(boca, true);
    if (c.arma.foguete) {
      const dir = this.espalhar(frente, abertura);
      const f = this.lancarFoguete(c, boca, dir);
      this.registro = null;
      this.enviarRede({ k: "foguete", n: f.n, o: vet(boca), v: vet(dir, 3) });
    } else {
      let acertos = 0, cabeca = false, dano = 0;
      for (let i = 0; i < c.arma.tiros; i++) {
        const dir = this.espalhar(frente, abertura);
        const hit = this.raio(origem, dir, c);
        const fim = hit ? hit.point : origem.clone().addScaledVector(dir, 60);
        if (i < 8) registro.fins.push(vet(fim));
        this.tracante(boca, fim, 0xfff1a8);
        if (hit?.dono === this.ele) {
          const cab = hit.point.y > this.ele.altura * 0.74;
          cabeca ||= cab;
          dano += c.arma.dano * (cab ? RT.CABECA_MULT : 1);
          acertos++;
        } else if (hit) {
          this.faisca(hit.point);
          if (hit.bloco) this.danificarBloco(hit.bloco, c.arma.parede, hit.point);
        }
      }
      if (acertos) this.ferir(this.ele, dano, cabeca, c);
      this.registro = null;
      this.enviarRede({ k: "tiro", f: registro.fins, b: registro.blocos, a: registro.dano, c: registro.cabeca });
    }
    if (c.municao === 0) setTimeout(() => this.vivo && this.recarregar(c), 250);
    this.atualizarHud();
  }

  espalhar(dir, abertura) {
    if (!abertura) return dir.clone();
    const d = dir.clone();
    const eixo1 = new THREE.Vector3().crossVectors(d, new THREE.Vector3(0, 1, 0)).normalize();
    const eixo2 = new THREE.Vector3().crossVectors(eixo1, d).normalize();
    const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * abertura;
    return d.addScaledVector(eixo1, Math.cos(a) * r).addScaledVector(eixo2, Math.sin(a) * r).normalize();
  }

  /** Raio contra paredes (de pé) e o inimigo de quem atira. Devolve { point, dono?, parede? } ou null. */
  raio(origem, dir, atirador, distMax = 80, semProprias = false) {
    const alvos = this.paredes.filter((p) => !semProprias || p.lado !== atirador.lado).map((p) => p.grupo);
    const outro = atirador === this.eu ? this.ele : this.eu;
    if (!outro.caiu) alvos.push(outro.mesh);
    this.raycaster.set(origem, dir);
    this.raycaster.far = distMax;
    const hits = this.raycaster.intersectObjects(alvos, true);
    for (const h of hits) {
      if (h.object === outro.mesh.userData.sombra) continue;
      let o = h.object, bloco = null;
      while (o && !bloco && !o.userData.dono) { bloco = o.userData.bloco || null; o = o.parent; }
      if (bloco) return { point: h.point, parede: bloco.parede, bloco };
      if (h.object.userData.dono) return { point: h.point, dono: h.object.userData.dono };
    }
    return null;
  }

  /** O alvo está visível para quem atira (linha de visão até peito ou cabeça)? */
  enxerga(de, para) {
    const olho = new THREE.Vector3(de.x, de.altura * 0.85, de.z);
    for (const f of [0.55, 0.85]) {
      const ponto = new THREE.Vector3(para.x, para.altura * f, para.z);
      const dir = ponto.clone().sub(olho);
      const dist = dir.length();
      const hit = this.raio(olho, dir.normalize(), de, dist + 1);
      if (hit?.dono === para) return true;
    }
    return false;
  }

  lancarFoguete(c, origem, dir, remoto = false) {
    const m = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.4, 6), new THREE.MeshBasicMaterial({ color: 0xffa040 }));
    m.position.copy(origem);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    this.cena.add(m);
    const f = { tipo: "foguete", m, dir: dir.clone(), vel: c.arma.foguete.velocidade, atirador: c, vida: 4, rastro: 0, n: (this.nFoguete = (this.nFoguete || 0) + 1), remoto };
    this.efeitos.push(f);
    return f;
  }

  explodir(ponto, atirador, paredeAtingida, alvoDireto) {
    this.explosaoVisual(ponto, atirador);
    // online, a explosão do foguete do adversário chega pronta (blocos e dano) pela rede
    if (this.rede && atirador !== this.eu) return;
    const registro = this.registrar();
    this.efeitoExplosao(ponto, atirador, paredeAtingida, alvoDireto);
    this.registro = null;
    if (this.rede) this.enviarRede({ k: "explosao", n: registro.n, p: vet(ponto), b: registro.blocos, a: registro.dano });
  }

  explosaoVisual(ponto, atirador) {
    somExplosao();
    this.tremor = Math.max(this.tremor, atirador.meu ? 0.45 : 0.8);
    // bola de fogo
    const bola = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true }));
    bola.position.copy(ponto);
    this.cena.add(bola);
    this.efeitos.push({ tipo: "bola", m: bola, t: 0, dur: 0.45 });
    for (let i = 0; i < 14; i++) this.faisca(ponto, 0xff8a3d, 1.6);
  }

  efeitoExplosao(ponto, atirador, paredeAtingida, alvoDireto) {
    const raio = atirador.arma.foguete.raio;
    const alvo = atirador === this.eu ? this.ele : this.eu;
    // arranca os blocos em volta da explosão (de qualquer parede)
    const FP = RT.FOGUETE_PAREDE, pos = new THREE.Vector3();
    for (const p of this.paredes) {
      if (Math.abs(p.x - ponto.x) > PAREDE.larg / 2 + FP.raio || Math.abs(p.lado * Z_PAREDE - ponto.z) > FP.raio + 0.5) continue;
      for (const b of [...p.blocos]) {
        const d = b.mesh.getWorldPosition(pos).distanceTo(ponto);
        if (d < FP.raio) this.danificarBloco(b, FP.dano * (1 - (d / FP.raio) * 0.65), null, ponto);
      }
    }
    if (alvo.caiu) return;
    const centro = new THREE.Vector3(alvo.x, alvo.altura * 0.5, alvo.z);
    const dist = alvoDireto ? 0 : centro.distanceTo(ponto);
    if (dist > raio) return;
    let dano = atirador.arma.dano * (alvoDireto ? 1 : 1 - (dist / raio) * 0.6);
    if (paredeAtingida && !alvoDireto) dano *= RT.EXPLOSAO_ATRAS_PAREDE;
    this.ferir(alvo, dano, false, atirador);
  }

  /** Um bloco de parede apanha: racha, escurece e, zerado, cai abrindo uma brecha. */
  danificarBloco(b, dano, ponto, origemExplosao = null) {
    if (b.vida <= 0 || !dano) return;
    dano = Math.round(dano);
    if (this.registro && this.registro.blocos.length < 40) this.registro.blocos.push([b.parede.lado, b.parede.i, b.id, dano]);
    b.vida -= dano;
    const p = b.parede, m = b.mesh;
    const pos = m.getWorldPosition(new THREE.Vector3());
    // lasquinhas da cor da parede
    const lascas = b.vida <= 0 ? 4 : dano >= 30 ? 2 : Math.random() < 0.5 ? 1 : 0;
    for (let k = 0; k < lascas; k++) {
      const t = b.vida <= 0 ? rnd(0.16, 0.3) : rnd(0.05, 0.1);
      const q = new THREE.Mesh(new THREE.BoxGeometry(t, t, t), this.matBloco[1]);
      q.position.copy(ponto || pos).add(new THREE.Vector3(rnd(-0.15, 0.15), rnd(-0.15, 0.15), 0));
      const v = origemExplosao ? pos.clone().sub(origemExplosao).setY(0).normalize().multiplyScalar(rnd(3, 6))
        : new THREE.Vector3(rnd(-1.5, 1.5), 0, -p.lado * rnd(0.5, 2.5));
      v.y = rnd(1.5, 4);
      this.cena.add(q);
      this.efeitos.push({ tipo: "entulho", m: q, v, t: 0, dur: b.vida <= 0 ? 1.2 : 0.6 });
    }
    if (b.vida > 0) {
      const f = b.vida / RT.BLOCO_VIDA;
      m.material = this.matBloco[f > 0.66 ? 0 : f > 0.33 ? 1 : 2];
      // vai ficando "mordido"
      const e = 0.82 + 0.18 * f;
      m.scale.set(e, e, 0.9 + 0.1 * f);
      m.rotation.z = (1 - f) * rnd(-0.12, 0.12);
      return;
    }
    // caiu: some da parede e abre a brecha
    const agora = performance.now();
    if (agora - (this.ultimaQuebra || 0) > 90) { this.ultimaQuebra = agora; somQuebra(); }
    p.grupo.remove(m);
    p.blocos.splice(p.blocos.indexOf(b), 1);
    p.protege = p.blocos.filter((x) => x.meio).length / p.nMeio;
    if (!p.avisou && p.protege < RT.PAREDE_PROTEGE) {
      p.avisou = true;
      if (p.lado === 1) this.avisar("Sua parede está caindo! Troque de cover", 1600);
    }
    this.atualizarHud();
  }

  ferir(alvo, dano, cabeca, atirador) {
    if (alvo.caiu || alvo.hp <= 0 || this.fase !== "luta") return;
    dano = Math.max(1, Math.round(dano));
    if (this.registro && alvo === this.ele) { this.registro.dano += dano; this.registro.cabeca ||= cabeca; }
    alvo.hp = Math.max(0, alvo.hp - dano);
    if (alvo.meu) {
      somDor();
      this.tremor = Math.max(this.tremor, 0.35);
      this.dom.classList.remove("doeu"); void this.dom.offsetWidth; this.dom.classList.add("doeu");
    } else {
      somAcerto(cabeca);
      this.marcarAcerto(cabeca);
      this.numero(alvo, dano, cabeca);
      this.botEstado.danoNoEspiar += dano;
    }
    this.atualizarHud();
    // online quem decide o fim é o host (o "fim" chega logo em seguida)
    if (alvo.hp <= 0 && !this.rede) this.terminar(atirador === this.eu ? "eu" : "ele", cabeca ? "Tiro na cabeça!" : null);
  }

  /* =========================================================== efeitos */

  /** Rastro do tiro: um bastão fino e brilhante do cano até onde bateu. */
  tracante(de, ate, cor) {
    const dir = ate.clone().sub(de);
    const comp = dir.length();
    if (comp < 0.05) return;
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, comp, 4, 1, true),
      new THREE.MeshBasicMaterial({ color: cor, transparent: true, opacity: 0.95, depthWrite: false }));
    m.position.copy(de).addScaledVector(dir, 0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    this.cena.add(m);
    this.efeitos.push({ tipo: "linha", m, t: 0, dur: 0.1 });
  }

  clarao(ponto, meu) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(meu ? 0.08 : 0.16, 6, 4), new THREE.MeshBasicMaterial({ color: 0xffe08a, transparent: true }));
    m.position.copy(ponto);
    this.cena.add(m);
    this.efeitos.push({ tipo: "bola", m, t: 0, dur: 0.06 });
  }

  faisca(ponto, cor = 0xffe7a0, forca = 1) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.06), new THREE.MeshBasicMaterial({ color: cor }));
    m.position.copy(ponto);
    this.cena.add(m);
    this.efeitos.push({ tipo: "entulho", m, v: new THREE.Vector3(rnd(-2, 2), rnd(1, 3.5), rnd(-2, 2)).multiplyScalar(forca), t: 0, dur: 0.4 });
  }

  marcarAcerto(cabeca) {
    const m = this.$(".tt-marca");
    m.className = `tt-marca ${cabeca ? "cabeca" : ""}`;
    void m.offsetWidth;
    m.classList.add("ativa");
  }

  numero(alvo, dano, cabeca) {
    const v = new THREE.Vector3(alvo.x + rnd(-0.3, 0.3), alvo.altura + 0.2, alvo.z).project(this.camera);
    if (v.z > 1) return;
    const el = document.createElement("b");
    el.className = cabeca ? "cabeca" : "";
    el.textContent = cabeca ? `${dano}!` : dano;
    el.style.left = `${(v.x * 0.5 + 0.5) * 100}%`;
    el.style.top = `${(-v.y * 0.5 + 0.5) * 100}%`;
    this.$(".tt-numeros").appendChild(el);
    setTimeout(() => el.remove(), 900);
  }

  avisar(texto, ms = 1200) {
    const a = this.$(".tt-aviso");
    a.textContent = texto;
    a.hidden = false;
    clearTimeout(this.timerAviso);
    this.timerAviso = setTimeout(() => { if (this.dom) a.hidden = true; }, ms);
  }

  /* =========================================================== HUD */

  atualizarHud(inicio = false) {
    if (!this.dom) return;
    const barra = (sel, c) => {
      const el = this.$(sel);
      el.querySelector("b").style.width = `${(c.hp / c.hpMax) * 100}%`;
      el.querySelector("em").textContent = `${Math.ceil(c.hp)}/${c.hpMax}`;
      el.classList.toggle("baixa", c.hp / c.hpMax < 0.3);
    };
    barra(".tt-vida.eu", this.eu);
    barra(".tt-vida.ele", this.ele);
    const c = this.eu;
    this.$(".tt-municao b").textContent = c.recarregando > 0 ? "…" : `${c.municao}/${c.arma.pente}`;
    this.$(".tt-municao").classList.toggle("vazio", c.municao === 0);
    this.dom.querySelectorAll(".tt-parede").forEach((b) => {
      const i = +b.dataset.parede;
      b.classList.toggle("ativa", i === c.parede);
      b.classList.toggle("quebrada", this.paredes.find((p) => p.lado === 1 && p.i === i).protege < RT.PAREDE_PROTEGE);
    });
    if (inicio) {
      this.dom.classList.add(`arma-${c.tipo}`);
      this.dom.classList.toggle("sem-modelo", !MODELOS.has(c.tipo));
    }
  }

  /* =========================================================== loop */

  quadro(agora) {
    if (!this.vivo) return;
    this.loop = requestAnimationFrame((t) => this.quadro(t));
    const real = Math.min(0.25, (agora - this.ultimo) / 1000); // relógio do duelo: tempo de verdade
    const dt = Math.min(0.05, real);                            // física: passos pequenos
    this.ultimo = agora;
    if (document.hidden) return;

    this.moverCombatente(this.eu, dt);
    this.moverCombatente(this.ele, dt);
    const mi = this.marcaInimigo;
    mi.position.set(this.ele.x, PAREDE.alt + 0.7 + Math.sin(agora / 250) * 0.12, this.ele.z);
    mi.rotation.y += dt * 3;
    mi.visible = !this.ele.caiu && this.fase !== "fim";
    if (this.rede && this.fimLuta) this.tempo = (this.fimLuta - agora) / 1000;
    if (this.fase === "luta") {
      if (!this.rede) this.tempo -= real;
      const seg = Math.max(0, Math.ceil(this.tempo));
      const el = this.$(".tt-tempo");
      if (el.textContent !== String(seg)) {
        el.textContent = seg;
        el.classList.toggle("acabando", seg <= 10);
        if (seg <= 5 && seg > 0) somBip(false);
      }
      if (this.tempo <= 0) this.tempoEsgotado();
      if ((this.atirando || this.tiroPendente) && this.podeAtirar(this.eu)) {
        this.tentarAtirar();
        this.disparouNoAperto = true;
        if (this.tiroPendente) { this.tiroPendente = false; this.voltarAoCover(); }
      }
      if (this.tiroPendente && (!this.eu.espiar || this.eu.correndo)) this.tiroPendente = false;
      if (this.rede) this.enviarPos(); else this.pensarBot(dt);
    }
    this.atualizarEfeitos(dt);
    this.posicionarCamera(dt);
    this.renderer.render(this.cena, this.camera);
  }

  moverCombatente(c, dt) {
    if (c.caiu) {
      c.caiu = Math.min(1, c.caiu + dt * 2.2);
      c.mesh.rotation.x = (c.meu ? 1 : -1) * c.caiu * 1.45;
      c.mesh.position.y = -c.caiu * 0.1;
      return;
    }
    if (c.espera > 0) c.espera -= dt;
    if (c.recarregando > 0) {
      c.recarregando -= dt;
      if (c.recarregando <= 0) { c.municao = c.arma.pente; if (c.meu) this.atualizarHud(); }
    }
    const base = XS[c.parede];
    const alvoX = c.espiar && !c.correndo ? base + ESPIAR[c.parede] * DIST_ESPIAR : base;
    const vel = c.correndo ? VEL_CORRIDA : VEL_ESPIAR;
    const dx = alvoX - c.x;
    const passo = Math.sign(dx) * Math.min(Math.abs(dx), vel * dt);
    c.x += passo;
    if (c.correndo && Math.abs(alvoX - c.x) < 0.02) { c.correndo = false; if (c.meu) this.atualizarHud(); }
    c.progresso = c.correndo ? 1 : limitar(Math.abs(c.x - base) / DIST_ESPIAR, 0, 1);
    c.mesh.position.x = c.x;
    // balanço ao correr / inclinação ao espiar
    const t = performance.now() / 1000;
    c.mesh.position.y = c.correndo ? Math.abs(Math.sin(t * 14)) * 0.12 : 0;
    const inclina = c.correndo ? -Math.sign(dx || 1) * 0.12 : 0;
    c.mesh.rotation.z += (inclina * (c.meu ? 1 : -1) - c.mesh.rotation.z) * Math.min(1, dt * 10);
    // vira o corpo para o inimigo quando está fora do cover
    const outro = c === this.eu ? this.ele : this.eu;
    const ang = Math.atan2(outro.x - c.x, Math.abs(outro.z - c.z)) * (c.progresso > 0.3 ? 1 : 0);
    const alvoRot = (c.meu ? 0 : Math.PI) - ang * (c.meu ? 1 : -1);
    c.mesh.rotation.y += (alvoRot - c.mesh.rotation.y) * Math.min(1, dt * 8);
  }

  posicionarCamera(dt) {
    const c = this.eu;
    const fora = c.espiar && !c.correndo && this.fase !== "fim";
    const querFp = fora && this.ads && c.progresso > 0.55;
    const querOmbro = fora && !this.ads;
    this.fp += ((querFp ? 1 : 0) - this.fp) * Math.min(1, dt * 12);
    this.ombro += ((querOmbro ? 1 : 0) - this.ombro) * Math.min(1, dt * 9);
    const cam = this.camera;
    // terceira pessoa: atrás e acima do ombro, olhando para o lado do inimigo
    // alto o bastante para ver por cima da própria parede as paredes do inimigo
    const tp = new THREE.Vector3(c.x * 0.85 + 1.3, 5.2, c.z + 6);
    const olharTp = new THREE.Vector3(c.x * 0.3, 0, -3);
    // primeira pessoa: nos "olhos" da peça
    const fp = new THREE.Vector3(c.x, c.altura * 0.86, c.z - 0.25);
    const dirFp = this.baseAlvo.clone().sub(fp).normalize();
    // aplica o giro do dedo/mouse
    const yawQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw);
    dirFp.applyQuaternion(yawQ);
    const lado = new THREE.Vector3().crossVectors(dirFp, new THREE.Vector3(0, 1, 0)).normalize();
    dirFp.applyQuaternion(new THREE.Quaternion().setFromAxisAngle(lado, this.pitch)).normalize();
    const olharFp = fp.clone().add(dirFp);
    // por cima do ombro (do lado em que a peça sai da parede): mesma direção da mira
    const s = ESPIAR[c.parede];
    const om = new THREE.Vector3(c.x + s * 1.05, c.altura + 1.0, c.z + 3.9);
    const dirOm = this.baseAlvo.clone().sub(om).normalize().applyQuaternion(yawQ);
    const ladoOm = new THREE.Vector3().crossVectors(dirOm, new THREE.Vector3(0, 1, 0)).normalize();
    dirOm.applyQuaternion(new THREE.Quaternion().setFromAxisAngle(ladoOm, this.pitch)).normalize();
    const olharOm = om.clone().addScaledVector(dirOm, 12);

    const k = this.fp, ko = this.ombro * (1 - k);
    const pos3 = new THREE.Vector3().lerpVectors(tp, om, ko);
    const olhar3 = new THREE.Vector3().lerpVectors(olharTp, olharOm, ko);
    cam.position.lerpVectors(pos3, fp, k);
    const olhar = new THREE.Vector3().lerpVectors(olhar3, olharFp, k);
    cam.lookAt(olhar);
    if (this.tremor > 0) {
      cam.position.x += rnd(-1, 1) * this.tremor * 0.08;
      cam.position.y += rnd(-1, 1) * this.tremor * 0.08;
      cam.rotation.z += rnd(-1, 1) * this.tremor * 0.02;
      this.tremor = Math.max(0, this.tremor - dt * 2.5);
    }
    const fov = this.fovPara(1 + (c.arma.zoom - 1) * k);
    if (Math.abs(cam.fov - fov) > 0.05) { cam.fov = fov; cam.updateProjectionMatrix(); }
    c.mesh.visible = k < 0.6;
    // mirando, a arma vai para o meio (abaixo da mira)
    // mirando, a arma aparece logo abaixo da mira (o rifle não: a luneta cobre a tela)
    this.viewmodel.grupo.visible = k > 0.6 && c.tipo !== "b";
    this.coice = Math.max(0, this.coice - dt * 8);
    const [vx, vy, vz] = POSE_MIRA[c.tipo];
    this.viewmodel.grupo.position.set(vx, vy - this.coice * 0.03, vz + this.coice * 0.09);
    this.viewmodel.grupo.rotation.x = this.coice * 0.18;
    this.dom.classList.toggle("mirando", k > 0.6);
    this.dom.classList.toggle("quadril", ko > 0.6 && c.progresso > 0.5);
    this.dom.classList.toggle("zoom", k > 0.6 && c.arma.zoom > 3);
    this.dom.classList.toggle("exposto", c.progresso > 0.4 || c.correndo);
  }

  atualizarEfeitos(dt) {
    const fica = [];
    for (const e of this.efeitos) {
      if (e.tipo === "foguete") {
        const passo = e.vel * dt;
        const hit = this.raio(e.m.position, e.dir, e.atirador, passo + 0.1);
        const chao = e.m.position.y + e.dir.y * passo <= 0.05;
        if (hit || chao || (e.vida -= dt) <= 0) {
          const ponto = hit ? hit.point : e.m.position.clone();
          this.cena.remove(e.m);
          // o foguete do adversário só some: a explosão dele chega pela rede
          if (e.remoto) continue;
          this.nExplosao = e.n;
          this.explodir(ponto, e.atirador, hit?.parede || null, Boolean(hit?.dono));
          continue;
        }
        e.m.position.addScaledVector(e.dir, passo);
        if ((e.rastro -= dt) <= 0) { e.rastro = 0.03; this.faisca(e.m.position, 0xbbbbbb, 0.2); }
        fica.push(e);
        continue;
      }
      e.t += dt;
      const k = e.t / e.dur;
      if (k >= 1) { this.cena.remove(e.m); e.m.geometry?.dispose(); continue; }
      if (e.tipo === "linha") e.m.material.opacity = 0.9 * (1 - k);
      else if (e.tipo === "bola") { e.m.scale.setScalar(1 + k * 3); e.m.material.opacity = 1 - k; }
      else if (e.tipo === "entulho") {
        e.v.y -= 12 * dt;
        e.m.position.addScaledVector(e.v, dt);
        if (e.m.position.y < 0.05) { e.m.position.y = 0.05; e.v.multiplyScalar(0.4); }
        e.m.rotation.x += dt * 5;
      }
      fica.push(e);
    }
    this.efeitos = fica;
  }

  /* =========================================================== bot */

  pensarBot(dt) {
    const b = this.ele, s = this.botEstado, ia = this.ia, eu = this.eu;
    if (b.caiu) return;
    s.t -= dt;
    const paredeOk = (i) => this.paredes.find((p) => p.lado === -1 && p.i === i).protege >= RT.PAREDE_PROTEGE;
    const vejo = b.progresso > 0.6 && !b.correndo && this.enxerga(b, eu);

    if (s.modo === "cover") {
      b.espiar = false;
      if (b.municao < b.arma.pente && b.recarregando <= 0 && (b.municao === 0 || Math.random() < dt * 0.8)) this.recarregar(b);
      // você está exposto faz tempo: ele sai mais cedo para revidar
      if (ia.contra && eu.progresso > 0.6 && !eu.correndo) s.expostoT = (s.expostoT || 0) + dt; else s.expostoT = 0;
      if (s.expostoT > 1.1 && s.t > 0.3) s.t = Math.min(s.t, rnd(0.15, 0.45));
      if (!paredeOk(b.parede)) { this.botTrocar(paredeOk); return; }
      if (s.t <= 0 && b.recarregando <= 0) {
        if (Math.random() < ia.troca) { this.botTrocar(paredeOk); return; }
        s.modo = "espiar"; s.t = rnd(...ia.espiar); s.danoNoEspiar = 0; s.viuDesde = null;
        b.espiar = true;
      }
      return;
    }
    if (s.modo === "correr") {
      if (!b.correndo) { s.modo = "cover"; s.t = rnd(0.3, 0.9); }
      // correndo, às vezes atira para "segurar" você (sem pontaria)
      return;
    }
    // espiando
    b.espiar = true;
    if (vejo) s.viuDesde ??= performance.now();
    else s.viuDesde = null;
    const reagiu = s.viuDesde && (performance.now() - s.viuDesde) / 1000 >= ia.reacao;
    if (this.podeAtirar(b)) {
      if (reagiu) this.botAtirar(true);
      else if (!vejo && b.progresso > 0.9 && Math.random() < dt * 1.2 && b.arma.foguete) this.botAtirar(false); // foguete na sua parede
      else if (!vejo && b.progresso > 0.9 && Math.random() < dt * 2.2 && !b.arma.foguete) this.botAtirar(false); // tiro de "pressão" na parede
    }
    const apanhou = s.danoNoEspiar > b.hpMax * 0.22;
    if (s.t <= 0 || b.municao === 0 || apanhou) {
      s.modo = "cover";
      s.t = rnd(...ia.cover) * (apanhou ? 1.3 : 1);
      b.espiar = false;
      if (b.municao === 0) this.recarregar(b);
    }
  }

  botTrocar(paredeOk) {
    const b = this.ele, s = this.botEstado;
    const opcoes = [0, 1, 2].filter((i) => i !== b.parede && paredeOk(i));
    if (!opcoes.length) { s.modo = "espiar"; s.t = rnd(...this.ia.espiar); b.espiar = true; return; }
    this.mudarParede(b, opcoes[Math.floor(Math.random() * opcoes.length)]);
    s.modo = "correr";
  }

  /** O bot atira. mirando = viu você e já reagiu (pode acertar); senão é tiro na parede. */
  botAtirar(mirando) {
    const b = this.ele, eu = this.eu;
    b.espera = b.arma.cadencia * rnd(1, 1.25);
    b.municao--;
    somDistante(b.tipo);
    const boca = b.mesh.userData.arma.grupo.localToWorld(b.mesh.userData.arma.boca.clone());
    this.clarao(boca, false);
    const peito = new THREE.Vector3(eu.x, eu.altura * 0.6, eu.z);
    if (b.arma.foguete) {
      const erro = (1 - this.ia.precisao) * (mirando ? 2.2 : 0.6);
      const alvo = mirando ? peito.add(new THREE.Vector3(rnd(-erro, erro), rnd(-erro * 0.4, erro * 0.4), 0))
        : new THREE.Vector3(XS[eu.parede] + rnd(-0.5, 0.5), rnd(0.8, 2), Z_PAREDE);
      this.lancarFoguete(b, boca, alvo.sub(boca).normalize());
      return;
    }
    let dano = 0, cabeca = false;
    for (let i = 0; i < b.arma.tiros; i++) {
      // chance de acertar: nível × arma; correndo é mais difícil de acertar
      let chance = this.ia.precisao * b.arma.precisaoBot * (eu.correndo ? 0.55 : 1);
      chance = limitar(chance, 0, 0.92);
      const acertou = mirando && Math.random() < chance;
      if (acertou) {
        const cab = Math.random() < this.ia.precisao * 0.22;
        cabeca ||= cab;
        dano += b.arma.dano * (cab ? RT.CABECA_MULT : 1);
        if (i < 3) this.tracante(boca, peito.clone().add(new THREE.Vector3(rnd(-0.2, 0.2), rnd(-0.3, 0.4), 0)), 0xff7b7b);
      } else {
        // erro: passa perto (ou bate na sua parede e vai quebrando ela)
        const quase = peito.clone().add(new THREE.Vector3(rnd(-1.2, 1.2), rnd(-0.6, 1.4), 0));
        const dir = quase.clone().sub(boca).normalize();
        const hit = this.raio(boca, dir, b);
        if (hit?.bloco) this.danificarBloco(hit.bloco, b.arma.parede, hit.point);
        if (i < 3) {
          const fim = hit && !hit.dono ? hit.point : quase.addScaledVector(dir, 6);
          this.tracante(boca, fim, 0xff7b7b);
          if (hit && !hit.dono) this.faisca(hit.point);
          else if (mirando) somZunido(); // passou perto
        }
      }
    }
    if (dano) this.ferir(eu, dano, cabeca, b);
  }

  /* =========================================================== rede (online) */

  enviarRede(msg) {
    if (!this.rede) return;
    try { this.rede.enviar({ ...msg, d: this.duelo.id }); } catch (e) { console.warn("[tiroteio] rede", e); }
  }

  /** Começa a anotar o que o meu disparo fez (blocos e dano) para mandar ao adversário. */
  registrar() {
    this.registro = this.rede ? { fins: [], blocos: [], dano: 0, cabeca: false, n: this.nExplosao } : null;
    return this.registro || { fins: [], blocos: [], dano: 0, cabeca: false };
  }

  /** Parede e se está fora do cover: manda quando muda (e de vez em quando, por garantia). */
  enviarPos(forcar = false) {
    if (!this.eu || this.fase === "fim") return;
    const pos = { p: this.eu.parede, e: this.eu.espiar && !this.eu.correndo };
    if (!forcar && this.posEnviada && this.posEnviada.p === pos.p && this.posEnviada.e === pos.e) return;
    this.posEnviada = pos;
    this.enviarRede({ k: "pos", ...pos });
  }

  /** Mensagem do host: começo, fim ou o que o adversário fez. */
  receber(m) {
    if (!m || m.d !== this.duelo.id) return;
    if (!this.vivo) { if (this.dom) this.filaRede.push(m); return; }
    const ele = this.ele;
    switch (m.k) {
      case "comecar": {
        if (this.fimLuta) return;
        const agora = performance.now();
        this.fimLuta = agora + m.luta + m.tempo;
        this.tempo = (m.luta + m.tempo) / 1000;
        this.intro(m.luta);
        return;
      }
      case "fim": {
        const souA = this.fichaEu === this.duelo.a;
        this.eu.hp = Math.max(0, Math.round(souA ? m.hpA : m.hpB));
        ele.hp = Math.max(0, Math.round(souA ? m.hpB : m.hpA));
        this.atualizarHud();
        this.terminar(this.eu.hp > 0 ? "eu" : "ele", typeof m.motivo === "string" ? m.motivo : "");
        return;
      }
      case "pos":
        if (ele.caiu || this.fase === "fim") return;
        if (m.p !== ele.parede) this.mudarParede(ele, Number(m.p) || 0);
        ele.espiar = Boolean(m.e) && !ele.correndo;
        return;
      case "tiro": {
        if (this.fase === "fim") return;
        somDistante(ele.tipo);
        const boca = ele.mesh.userData.arma.grupo.localToWorld(ele.mesh.userData.arma.boca.clone());
        this.clarao(boca, false);
        for (const f of (m.f || []).slice(0, 8)) {
          const fim = espelho(f);
          this.tracante(boca, fim, 0xff7b7b);
          if (fim.z < Z_PAREDE + 0.4 && fim.z > Z_PAREDE - 0.6) this.faisca(fim);
        }
        this.aplicarBlocos(m.b);
        if (m.a) this.ferir(this.eu, m.a, Boolean(m.c), ele);
        else if ((m.f || []).some((f) => -f[2] > Z_PAREDE + 0.5)) somZunido(); // passou por você
        return;
      }
      case "foguete": {
        if (this.fase === "fim" || !Array.isArray(m.o) || !Array.isArray(m.v)) return;
        somDistante(ele.tipo);
        const o = espelho(m.o);
        this.clarao(o, false);
        const f = this.lancarFoguete(ele, o, espelho(m.v).normalize(), true);
        f.nRemoto = m.n;
        return;
      }
      case "explosao": {
        if (!Array.isArray(m.p)) return;
        const ponto = espelho(m.p);
        // o foguete que ainda estava voando na minha tela some ali
        this.efeitos = this.efeitos.filter((e) => {
          if (e.tipo !== "foguete" || !e.remoto || e.nRemoto !== m.n) return true;
          this.cena.remove(e.m);
          return false;
        });
        this.explosaoVisual(ponto, ele);
        this.aplicarBlocos(m.b, ponto);
        if (m.a) this.ferir(this.eu, m.a, false, ele);
        return;
      }
      default:
    }
  }

  /** Blocos que o tiro do adversário quebrou: [lado (do ponto de vista dele), parede, bloco, dano]. */
  aplicarBlocos(lista, explosao = null) {
    if (!Array.isArray(lista)) return;
    for (const item of lista.slice(0, 40)) {
      if (!Array.isArray(item)) continue;
      const [lado, i, id, dano] = item.map(Number);
      const p = this.paredes.find((x) => x.lado === -lado && x.i === i);
      const b = p?.todos[id];
      if (b && b.vida > 0) this.danificarBloco(b, limitar(dano, 0, 400), null, explosao);
    }
  }

  /* =========================================================== fases */

  /** Contagem 3-2-1 e FOGO. luta = ms até o FOGO (online o host marca o mesmo para os dois). */
  async intro(luta = 3250) {
    const cont = this.$(".tt-contagem");
    this.$(".tt-carregando").hidden = true;
    const numeros = ["3", "2", "1"].slice(-Math.max(0, Math.min(3, Math.floor(luta / 650))));
    await new Promise((r) => setTimeout(r, Math.max(0, luta - numeros.length * 650)));
    for (const n of numeros) {
      if (!this.vivo) return;
      cont.textContent = n; cont.classList.remove("pulsa"); void cont.offsetWidth; cont.classList.add("pulsa");
      somBip(false);
      await new Promise((r) => setTimeout(r, 650));
    }
    if (!this.vivo || this.fase !== "intro") return;
    cont.textContent = "FOGO!";
    somBip(true);
    this.fase = "luta";
    this.dom.classList.add("lutando");
    setTimeout(() => this.dom?.classList.add("sem-intro"), 500);
    this.avisar(matchMedia("(pointer: coarse)").matches ? "Segure ATIRAR para sair atirando · toque MIRAR para mirar pela arma" : "Segure o botão direito para mirar · clique esquerdo para atirar", 2600);
  }

  tempoEsgotado() {
    if (this.rede) {
      // online o host decide pela vida dele (o "fim" chega em seguida)
      this.fase = "espera";
      this.atirando = false;
      this.eu.espiar = false;
      this.avisar("⏱ Acabou o tempo!", 3000);
      return;
    }
    const a = this.eu.hp / this.eu.hpMax, b = this.ele.hp / this.ele.hpMax;
    // empate de vida: a defesa segura a casa
    const souDefesa = this.eu.cor !== this.duelo.atacante;
    const venceuEu = a > b || (a === b && souDefesa);
    (venceuEu ? this.ele : this.eu).hp = 0;
    this.atualizarHud();
    this.terminar(venceuEu ? "eu" : "ele", "⏱ Acabou o tempo!");
  }

  terminar(vencedor, motivo) {
    if (this.fase === "fim") return;
    this.fase = "fim";
    this.atirando = false;
    this.eu.espiar = false;
    this.ele.espiar = false;
    this.soltarPonteiro();
    const perdedor = vencedor === "eu" ? this.ele : this.eu;
    perdedor.caiu = 0.001;
    this.dom.classList.add("acabou", "lutando", "sem-intro"); // online o fim pode chegar ainda na contagem
    const venceu = vencedor === "eu";
    const fim = this.$(".tt-final");
    const quem = nomeUnidade(perdedor.tipo, perdedor.cor);
    fim.innerHTML = `<small>${esc(motivo || "")}</small><b>${venceu ? "VITÓRIA!" : "DERROTA"}</b>
      <span>${esc(quem)} caiu!</span>`;
    fim.className = `tt-final ${venceu ? "ganhou" : "perdeu"}`;
    fim.hidden = false;
    if (venceu) { somTom(523, 0.15, 0.2, "triangle"); somTom(659, 0.15, 0.2, "triangle", 0.15); somTom(784, 0.35, 0.22, "triangle", 0.3); }
    else { somTom(330, 0.25, 0.2, "sawtooth"); somTom(247, 0.45, 0.2, "sawtooth", 0.25); }
    const d = this.duelo;
    const hp = (ficha) => (ficha === this.fichaEu ? this.eu.hp : this.ele.hp);
    const resultado = { hpAtacante: Math.round(hp(d.a)), hpDefensor: Math.round(hp(d.b)) };
    // a vida que sobrou nunca arredonda para 0 em quem ganhou
    if (resultado.hpAtacante <= 0 && resultado.hpDefensor <= 0) resultado.hpDefensor = 1;
    if (vencedor === "eu") resultado[this.fichaEu === d.a ? "hpAtacante" : "hpDefensor"] ||= 1;
    else resultado[this.fichaEle === d.a ? "hpAtacante" : "hpDefensor"] ||= 1;
    setTimeout(() => this.finalizar(resultado), 2600);
  }

  finalizar(resultado) {
    if (!this.dom && !this.vivo) return;
    this.vivo = false;
    cancelAnimationFrame(this.loop);
    clearInterval(this.timerRede);
    this.desligarControles?.();
    clearTimeout(this.timerAviso);
    if (this.renderer) {
      // os modelos das armas ficam guardados para o próximo tiroteio: não descarta
      this.cena?.traverse((o) => { if (o.userData.molde) return; o.geometry?.dispose?.(); if (o.material) [].concat(o.material).forEach((m) => { m.map?.dispose?.(); m.dispose?.(); }); });
      this.renderer.dispose();
      this.renderer.forceContextLoss?.();
      this.renderer = null;
    }
    pararMusica(400);
    this.desmontarDom();
    const r = this.resolver;
    this.resolver = null;
    r?.(resultado);
  }
}
