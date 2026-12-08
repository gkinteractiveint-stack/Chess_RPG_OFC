/**
 * folhas.js — Confete da torcida: papeizinhos e folhas que entram pelas
 * laterais da tela e caem devagar, balançando e virando como folha seca
 * caindo da árvore. Um canvas só, por cima do tabuleiro (abaixo de janelas).
 *
 * Só aparece no tabuleiro: na batalha (body.em-batalha) e no tiroteio
 * (body.em-tiroteio) nada nasce, e o que estava caindo some.
 */

const CORES = {
  brancas: { cores: ["#ffffff", "#f6f2e7", "#ece6d3", "#fffaf0", "#dcd5c0"], borda: "rgba(40, 30, 10, .22)" },
  pretas: { cores: ["#15161b", "#25262e", "#33343d", "#0b0b0e", "#45464f"], borda: "rgba(255, 255, 255, .38)" },
};

const rnd = (a, b) => a + Math.random() * (b - a);
let canvas = null, ctx = null, particulas = [], quadro = 0, ultimo = 0;

/** Combate na tela (batalha RPG ou tiroteio TPS)? */
export function emCombate() {
  const c = document.body.classList;
  return c.contains("em-batalha") || c.contains("em-tiroteio");
}

function montar() {
  if (canvas) return;
  canvas = document.createElement("canvas");
  canvas.className = "folhas-torcida";
  canvas.setAttribute("aria-hidden", "true");
  document.body.appendChild(canvas);
  ctx = canvas.getContext("2d");
  redimensionar();
  addEventListener("resize", redimensionar);
}

function redimensionar() {
  if (!canvas) return;
  const dpr = Math.min(2, devicePixelRatio || 1);
  canvas.width = Math.round(innerWidth * dpr);
  canvas.height = Math.round(innerHeight * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

/**
 * Solta a torcida na cor escolhida.
 * @param {"brancas"|"pretas"} cor
 * @param {number} [qtd]  quantos por lateral
 */
export function chuvaDeFolhas(cor, qtd = 34) {
  if (emCombate()) return;
  if (globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) qtd = Math.min(qtd, 10);
  montar();
  const paleta = CORES[cor] || CORES.brancas;
  const W = innerWidth, H = innerHeight;
  for (const lado of [-1, 1]) {
    for (let i = 0; i < qtd; i++) {
      const folha = Math.random() < 0.45;
      particulas.push({
        nasce: performance.now() + rnd(0, 1400),      // sai em rajadas, não tudo junto
        x: lado < 0 ? rnd(-30, -8) : W + rnd(8, 30),
        y: rnd(H * 0.04, H * 0.5),
        vx: -lado * rnd(70, 250),                      // entra empurrado para dentro
        vy: rnd(-70, 10),
        queda: rnd(26, 58),                            // velocidade final: cai devagar
        balanco: rnd(35, 95), fBal: rnd(1.1, 2.3),     // vai e vem de lado
        fGiro: rnd(1.4, 2.8), fVira: rnd(2.2, 5),      // gangorra e "virar de face"
        fase: rnd(0, Math.PI * 2), giro0: rnd(-0.6, 0.6),
        w: folha ? rnd(9, 14) : rnd(6, 10), h: folha ? rnd(14, 22) : rnd(9, 15),
        folha, cor: paleta.cores[Math.floor(Math.random() * paleta.cores.length)], borda: paleta.borda,
      });
    }
  }
  if (!quadro) { ultimo = performance.now(); quadro = requestAnimationFrame(passo); }
}

function passo(t) {
  const dt = Math.min(0.05, (t - ultimo) / 1000);
  ultimo = t;
  const W = innerWidth, H = innerHeight;
  ctx.clearRect(0, 0, W, H);
  if (emCombate()) particulas = []; // combate começou: a torcida some
  const vivas = [];
  for (const p of particulas) {
    if (t < p.nasce) { vivas.push(p); continue; }
    const s = (t - p.nasce) / 1000;
    p.vx *= Math.exp(-1.5 * dt);
    p.vy = Math.min(p.queda, p.vy + 70 * dt);
    p.x += (p.vx + Math.sin(s * p.fBal + p.fase) * p.balanco) * dt;
    p.y += p.vy * dt;
    if (p.y > H + 40 || p.x < -80 || p.x > W + 80) continue;
    vivas.push(p);
    desenhar(p, s);
  }
  particulas = vivas;
  quadro = particulas.length ? requestAnimationFrame(passo) : 0;
  if (!quadro) ctx.clearRect(0, 0, W, H);
}

function desenhar(p, s) {
  const giro = p.giro0 + Math.sin(s * p.fGiro + p.fase) * 0.9;   // balança como gangorra
  const vira = Math.cos(s * p.fVira + p.fase * 1.7);             // vira de face (efeito 3D)
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(giro);
  ctx.scale(1, Math.max(0.08, Math.abs(vira)));
  ctx.fillStyle = p.cor;
  ctx.strokeStyle = p.borda;
  ctx.lineWidth = 1;
  ctx.beginPath();
  if (p.folha) {
    ctx.moveTo(0, -p.h / 2);
    ctx.quadraticCurveTo(p.w * 0.75, -p.h * 0.1, 0, p.h / 2);
    ctx.quadraticCurveTo(-p.w * 0.75, -p.h * 0.1, 0, -p.h / 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath(); // nervura
    ctx.moveTo(0, -p.h / 2 + 2);
    ctx.lineTo(0, p.h / 2 + 3);
    ctx.stroke();
  } else {
    ctx.rect(-p.w / 2, -p.h / 2, p.w, p.h);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

/** Some com tudo (saiu da sala). */
export function pararFolhas() {
  particulas = [];
  if (quadro) cancelAnimationFrame(quadro);
  quadro = 0;
  ctx?.clearRect(0, 0, innerWidth, innerHeight);
}
