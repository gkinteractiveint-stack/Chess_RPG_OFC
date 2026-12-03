/**
 * efeitos.js — Partículas e confete feitos só com DOM + CSS (sem canvas, sem libs).
 * Cada partícula recebe variáveis CSS (direção, distância, giro) e a animação
 * fica no CSS; o elemento se remove sozinho ao terminar.
 */

const rnd = (a, b) => a + Math.random() * (b - a);

/**
 * Explosão de estilhaços num ponto (captura de peça).
 * @param {HTMLElement} camada  elemento posicionado (position: relative/absolute)
 * @param {number} x,y          centro em % da camada
 * @param {string} cor          "brancas" | "pretas"
 */
export function explosao(camada, x, y, cor = "brancas", qtd = 16) {
  for (let i = 0; i < qtd; i++) {
    const p = document.createElement("i");
    p.className = `particula particula-${cor}`;
    const ang = (Math.PI * 2 * i) / qtd + rnd(-0.3, 0.3);
    const dist = rnd(40, 110);
    p.style.cssText = `left:${x}%;top:${y}%;--dx:${Math.cos(ang) * dist}px;--dy:${Math.sin(ang) * dist}px;` +
      `--giro:${rnd(-540, 540)}deg;--tam:${rnd(4, 11)}px;animation-delay:${rnd(0, 60)}ms`;
    p.addEventListener("animationend", () => p.remove());
    camada.appendChild(p);
  }
  // Anel de choque
  const anel = document.createElement("i");
  anel.className = "onda-choque";
  anel.style.cssText = `left:${x}%;top:${y}%`;
  anel.addEventListener("animationend", () => anel.remove());
  camada.appendChild(anel);
}

/** Ondinha ("splash") ao tocar numa casa. */
export function respingo(camada, x, y, classe = "") {
  const r = document.createElement("i");
  r.className = `respingo ${classe}`;
  r.style.cssText = `left:${x}%;top:${y}%`;
  r.addEventListener("animationend", () => r.remove());
  camada.appendChild(r);
}

/** Chuva de confete na tela inteira (vitória). */
export function confete(qtd = 140) {
  const cores = ["#ffd166", "#06d6a0", "#ef476f", "#118ab2", "#ffffff", "#c77dff"];
  const caixa = document.createElement("div");
  caixa.className = "confete-caixa";
  document.body.appendChild(caixa);
  for (let i = 0; i < qtd; i++) {
    const c = document.createElement("i");
    c.className = "confete";
    c.style.cssText = `left:${rnd(0, 100)}vw;background:${cores[i % cores.length]};` +
      `--queda:${rnd(2.2, 4.2)}s;--atraso:${rnd(0, 0.9)}s;--deriva:${rnd(-120, 120)}px;` +
      `--giro:${rnd(360, 1440)}deg;width:${rnd(6, 12)}px;height:${rnd(8, 16)}px`;
    caixa.appendChild(c);
  }
  setTimeout(() => caixa.remove(), 5500);
}
