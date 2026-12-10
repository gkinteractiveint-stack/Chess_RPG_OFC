/**
 * clashingUI.js — O que o modo Clashing desenha:
 *   • CenarioClashing: muralhas, área de invocação, casas-alvo da carta escolhida
 *     e as invocações planejadas (fantasmas) — camada .tab-clash do tabuleiro;
 *   • MaoClashing: a mão de cartas, a energia, as vidas e o botão "Pronto";
 *   • animarRodada(): a batalha automática, passo a passo;
 *   • abrirRegrasClashing(): a janela de regras.
 * Não conhece as regras: só lê o `extras` que clashing.js devolve
 * (os escudos vêm nas próprias peças e o tabuleiro desenha).
 */
import { CONFIG } from "../config.js";
import { explosao } from "./efeitos.js";
import { tocar } from "./som.js";
import { abrirModal } from "./modal.js";
import { svgPeca } from "./pecas.js";

export const CARTAS_INFO = {
  p: { nome: "Peão", custo: 1, alvo: "zona", poder: "Vira Dama na última fileira" },
  n: { nome: "Cavalo", custo: 3, alvo: "zona", poder: "Age já na rodada em que entra" },
  b: { nome: "Bispo", custo: 3, alvo: "zona", poder: "Dá escudo às aliadas vizinhas" },
  r: { nome: "Torre", custo: 4, alvo: "zona", poder: "Já entra com escudo" },
  q: { nome: "Dama", custo: 6, alvo: "zona", poder: "Age 2 vezes por rodada" },
  escudo: { nome: "Escudo", custo: 1, alvo: "aliada", poder: "Sua peça aguenta 1 golpe", icone: "🛡️" },
  muralha: { nome: "Muralha", custo: 2, alvo: "zona", poder: "Bloqueia por 3 rodadas", icone: "🧱" },
  raio: { nome: "Raio", custo: 3, alvo: "inimiga", poder: "Destrói 1 peça inimiga", icone: "⚡" },
  cura: { nome: "Cura", custo: 4, alvo: "nenhum", poder: "Rei recupera 1 de vida", icone: "❤️" },
};
const PECAS = new Set(["p", "n", "b", "r", "q"]);
const PASSO_MS = 470;
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

function arteCarta(carta, cor) {
  if (PECAS.has(carta)) return `<span class="mc-arte-peca ${cor}">${svgPeca(carta)}</span>`;
  return `<span class="mc-arte-icone">${CARTAS_INFO[carta].icone}</span>`;
}

/* ===================================================================== cenário */

export class CenarioClashing {
  constructor(tab, camada) {
    this.tab = tab;
    this.cam = camada;
    this.muros = new Map();   // casa → elemento
    this.extras = [];         // marcas/fantasmas
    this.selos = [];          // números da ordem de ação
  }

  /** Números da ordem de ação em cima das peças: [{ casa, cor, n: [..] }] (null = apaga). */
  ordem(lista) {
    for (const el of this.selos) el.remove();
    this.selos = [];
    for (const o of lista || []) {
      const el = document.createElement("div");
      el.className = `cl cl-ordem ${o.cor || ""}${o.proximo || (o.proximo === undefined && o.n[0] === 1) ? " proxima" : ""}`;
      el.innerHTML = `<b title="Ordem de ação">${o.n.join("·")}</b>`;
      this.posicionar(el, o.casa);
      this.tab.camEfeitos.appendChild(el); // por cima das peças
      this.selos.push(el);
    }
  }

  posicionar(el, casa) {
    const { x, y } = this.tab.xy(casa);
    el.style.setProperty("--x", x);
    el.style.setProperty("--y", y);
    el.dataset.casa = casa;
  }

  reposicionar() {
    for (const el of this.cam.children) if (el.dataset.casa) this.posicionar(el, el.dataset.casa);
  }

  limpar() {
    this.ordem(null);
    this.cam.innerHTML = "";
    this.muros.clear();
    this.tab.el.classList.remove("clash-ativo");
  }

  /** Muralhas: [{casa, resta}] ou [casa]. */
  muralhas(lista) {
    this.tab.el.classList.add("clash-ativo");
    const querer = new Map(lista.map((m) => (typeof m === "string" ? [m, null] : [m.casa, m.resta])));
    for (const [casa, el] of this.muros) {
      if (querer.has(casa)) continue;
      el.classList.add("caindo");
      setTimeout(() => el.remove(), 420);
      this.muros.delete(casa);
    }
    for (const [casa, resta] of querer) {
      let el = this.muros.get(casa);
      if (!el) {
        el = document.createElement("div");
        el.className = "cl cl-muro surgindo";
        this.posicionar(el, casa);
        this.cam.prepend(el);
        this.muros.set(casa, el);
      }
      if (resta !== null) el.innerHTML = `<b title="Rodadas até a muralha cair">⏳${resta}</b>`;
    }
  }

  /** Casas onde a carta escolhida pode cair + as invocações já planejadas. */
  marcar({ zona = [], alvos = [], tipoAlvo = "", fantasmas = [] } = {}) {
    for (const el of this.extras) el.remove();
    this.extras = [];
    const novo = (classe, casa, html = "") => {
      const el = document.createElement("div");
      el.className = `cl ${classe}`;
      el.innerHTML = html;
      this.posicionar(el, casa);
      this.cam.appendChild(el);
      this.extras.push(el);
    };
    for (const c of zona) novo("cl-zona", c);
    for (const c of alvos) novo(`cl-alvo cl-alvo-${tipoAlvo}`, c, "<i></i>");
    for (const f of fantasmas) novo(`cl-fantasma${PECAS.has(f.carta) ? "" : " feitico"}`, f.casa, `${arteCarta(f.carta, f.cor)}<span class="cl-x">✕</span>`);
  }

  /** Efeito pontual numa casa (raio, cura, escudo...). */
  efeito(classe, casa, ms = 700) {
    const el = document.createElement("div");
    el.className = `cl cl-fx ${classe}`;
    this.posicionar(el, casa);
    this.tab.camEfeitos.appendChild(el); // por cima das peças
    setTimeout(() => el.remove(), ms);
  }

  tremer() {
    const el = this.tab.el;
    el.classList.remove("tremendo");
    void el.offsetWidth;
    el.classList.add("tremendo");
    clearTimeout(this._t);
    this._t = setTimeout(() => el.classList.remove("tremendo"), 450);
  }

  faixa(texto) {
    this.tab.el.querySelector(".clash-faixa")?.remove();
    if (!texto) return;
    const el = document.createElement("div");
    el.className = "clash-faixa";
    el.textContent = texto;
    this.tab.el.appendChild(el);
    setTimeout(() => el.remove(), 1400);
  }
}

/* ===================================================================== a batalha */

/**
 * Anima a rodada que acabou de ser resolvida (extras.anterior.passos).
 * `cancelado()` devolve true se a partida mudou no meio (aí para tudo).
 */
export async function animarRodada(tab, anterior, cancelado = () => false) {
  const cen = tab.clash;
  cen.marcar();
  cen.ordem(null);
  cen.faixa(`⚔ Rodada ${anterior.rodada}`);
  tocar("investida");
  await espera(650);
  for (const p of anterior.passos) {
    if (cancelado()) return;
    let ms = PASSO_MS;
    if (p.tipo === "ordem") {
      // Começa a luta: os números mostram quem age e em que ordem.
      cen.ordem(p.fila);
      await espera(900);
      continue;
    }
    if (p.fila) cen.ordem(p.fila.length ? marcarProxima(p.fila) : null);
    if (p.tipo === "golpe") {
      const el = tab.els[p.de];
      if (el) {
        tab.posicionar(el, p.para);
        el.classList.add("golpeando");
        await espera(CONFIG.ANIMACAO_MS);
        if (cancelado()) return;
        el.remove();
        delete tab.els[p.de];
      }
      const c = tab.centro(p.para);
      explosao(tab.camEfeitos, c.x, c.y, p.cor === "brancas" ? "pretas" : "brancas", 26);
      cen.efeito("cl-fx-golpe", p.para, 800);
      cen.tremer();
      tocar("critico");
      tab.render(p.pecas, { animar: true });
      ms = 750;
    } else if (p.tipo === "bloqueio") {
      tab.els[p.de]?.classList.add("investindo");
      setTimeout(() => tab.els[p.de]?.classList.remove("investindo"), 360);
      await espera(160);
      cen.efeito("cl-fx-escudo-quebra", p.para);
      tocar("escudo");
      tab.render(p.pecas, { animar: true });
    } else if (p.tipo === "mover" || p.tipo === "captura" || p.tipo === "promover") {
      tab.render(p.pecas, { lance: p.de && p.de !== p.para ? { de: p.de, para: p.para, captura: p.tipo === "captura" } : null });
      if (p.tipo === "captura") tocar("capturar");
      else if (p.tipo === "promover") { tocar("powerup"); cen.efeito("cl-fx-promove", p.para, 900); }
      else tocar("mover");
    } else if (p.tipo === "invocar") {
      cen.efeito(`cl-fx-portal ${p.cor}`, p.para, 700);
      tab.render(p.pecas, { animar: true });
      tocar("magia");
      ms = 330;
    } else if (p.tipo === "muralha") {
      tocar("muralha");
      ms = 330;
    } else if (p.tipo === "escudo") {
      cen.efeito("cl-fx-escudo", p.para);
      tab.render(p.pecas, { animar: true });
      tocar("escudo");
      ms = 380;
    } else if (p.tipo === "cura") {
      cen.efeito("cl-fx-cura", p.para, 900);
      tab.render(p.pecas, { animar: true });
      tocar("cura");
    } else if (p.tipo === "raio" || p.tipo === "raioEscudo") {
      cen.efeito("cl-fx-raio", p.para, 650);
      tocar("choque");
      cen.tremer();
      await espera(180);
      tab.render(p.pecas, { animar: true });
    }
    cen.muralhas(p.muralhas);
    await espera(ms);
  }
  cen.ordem(null);
  await espera(250);
}

/** Destaca quem age a seguir (o menor número que falta). */
function marcarProxima(fila) {
  const min = Math.min(...fila.flatMap((o) => o.n));
  return fila.map((o) => ({ ...o, n: [...o.n], proximo: o.n.includes(min) }));
}

/* ===================================================================== mão de cartas */

export class MaoClashing {
  static da(tela) {
    if (!tela._maoClash) tela._maoClash = new MaoClashing(tela);
    return tela._maoClash;
  }

  constructor(tela) {
    const el = document.createElement("div");
    el.className = "mao-clash";
    el.hidden = true;
    el.innerHTML = `
      <div class="mc-topo">
        <span class="mc-energia" title="Energia: paga as cartas. Ganha +2 por rodada (máx. 10) e o que sobrar fica guardado."></span>
        <span class="mc-rodada"></span>
        <span class="mc-vidas"></span>
      </div>
      <div class="mc-mao" role="list" aria-label="Suas cartas"></div>
      <div class="mc-acoes">
        <span class="mc-dica"></span>
        <button type="button" class="mc-pronto">⚔ Pronto</button>
      </div>`;
    tela.querySelector(".moldura-tabuleiro").after(el);
    this.el = el;
    this.$ = (s) => el.querySelector(s);
    this.plano = [];
    this.sel = null;
    this.chave = null;
    this.extras = null;
    this.cor = null;
    this.pode = false;
    this.pecas = {};
    this.tab = null;
    this.aoEnviar = null;
    this.$(".mc-mao").addEventListener("click", (e) => {
      const b = e.target.closest(".mc-carta");
      if (b) this.clicarCarta(Number(b.dataset.i));
    });
    this.$(".mc-pronto").addEventListener("click", () => this.enviar());
  }

  configurar({ aoEnviar }) { this.aoEnviar = aoEnviar; }

  /** Dois no mesmo aparelho: esconde as cartas enquanto o aparelho troca de mãos. */
  ocultar(sim) {
    this.el.classList.toggle("mc-oculta", sim);
    if (sim) this.tab?.clash.marcar();
  }

  mostrar(sim, tab = null) {
    this.el.hidden = !sim;
    this.el.closest(".partida")?.classList.toggle("com-mao-clash", sim);
    if (tab) this.tab = tab;
    if (!sim) { this.plano = []; this.sel = null; this.chave = null; this.tab?.clash.limpar(); }
  }

  get custoPlano() { return this.plano.reduce((t, p) => t + CARTAS_INFO[this.extras.mao[this.cor][p.i]].custo, 0); }
  get sobra() { return this.extras.energia[this.cor] - this.custoPlano; }

  /**
   * @param {object} extras  extras do Clashing
   * @param {string} cor     de quem é a mão mostrada
   * @param {boolean} pode   pode planejar agora?
   * @param {object} pecas   peças no tabuleiro (casa → peça)
   * @param {string} [aviso] texto quando não pode jogar (ex.: "Esperando…")
   */
  atualizar(extras, cor, pode, pecas, aviso = "") {
    if (!extras?.clashing || !cor) return;
    const chave = `${extras.rodada}:${cor}:${pode}:${extras.mao[cor].join(",")}`;
    if (chave !== this.chave) { this.plano = []; this.sel = null; this.chave = chave; }
    this.extras = extras;
    this.cor = cor;
    this.pode = pode;
    this.pecas = pecas;
    this.aviso = aviso;
    this.desenhar();
  }

  desenhar() {
    const x = this.extras;
    if (!x) return;
    const cor = this.cor, outra = cor === "brancas" ? "pretas" : "brancas";
    const sobra = this.sobra;
    const pips = Array.from({ length: x.energiaMax }, (_, k) => `<i class="${k < sobra ? "cheio" : k < x.energia[cor] ? "reservado" : ""}"></i>`).join("");
    this.$(".mc-energia").innerHTML = `⚡ <b>${sobra}</b><small>/${x.energiaMax}</small><span class="mc-pips">${pips}</span>`;
    this.$(".mc-rodada").textContent = `Rodada ${x.rodada}`;
    const coracoes = (n) => Array.from({ length: x.vidaMax }, (_, k) => (k < n ? "❤️" : "🖤")).join("");
    this.$(".mc-vidas").innerHTML = `<span title="Seu Rei">${coracoes(x.vida[cor])}</span><small>vs</small><span title="Rei rival">${coracoes(x.vida[outra])}</span>`;
    const usadas = new Set(this.plano.map((p) => p.i));
    this.$(".mc-mao").innerHTML = x.mao[cor].map((c, i) => {
      const info = CARTAS_INFO[c];
      const cls = [
        "mc-carta", PECAS.has(c) ? "peca" : "feitico",
        usadas.has(i) ? "usada" : "",
        this.sel === i ? "sel" : "",
        !usadas.has(i) && info.custo > sobra ? "cara" : "",
      ].join(" ");
      return `<button type="button" role="listitem" class="${cls}" data-i="${i}" ${this.pode ? "" : "disabled"} title="${info.nome} (${info.custo} ⚡): ${info.poder}">
        <span class="mc-custo">${info.custo}</span>
        ${arteCarta(c, cor)}
        <span class="mc-nome">${info.nome}</span>
        <span class="mc-poder">${info.poder}</span>
      </button>`;
    }).join("") || `<span class="mc-vazia">Sem cartas</span>`;
    const pronto = this.$(".mc-pronto");
    pronto.disabled = !this.pode;
    pronto.textContent = this.plano.length ? `⚔ Pronto (${this.plano.length})` : "⚔ Pronto";
    this.$(".mc-dica").textContent = !this.pode ? this.aviso
      : this.sel !== null ? (CARTAS_INFO[x.mao[cor][this.sel]].alvo === "zona" ? "Escolha uma casa nas suas 3 primeiras fileiras" : "Escolha o alvo no tabuleiro")
      : this.plano.length ? "Toque numa carta usada para desfazer" : "Escolha cartas e toque em Pronto";
    this.marcarTabuleiro();
  }

  alvosDe(i) {
    const carta = this.extras.mao[this.cor][i];
    const info = CARTAS_INFO[carta];
    const tomadas = new Set(this.plano.filter((p) => p.casa && CARTAS_INFO[this.extras.mao[this.cor][p.i]].alvo === "zona").map((p) => p.casa));
    if (info.alvo === "zona") return this.extras.livres[this.cor].filter((c) => !tomadas.has(c));
    const minha = info.alvo === "aliada";
    return Object.entries(this.pecas)
      .filter(([, p]) => p.tipo !== "k" && (p.cor === this.cor) === minha)
      .map(([c]) => c);
  }

  marcarTabuleiro() {
    if (!this.tab) return;
    const cen = this.tab.clash;
    if (!this.pode) { cen.marcar(); return; }
    const fantasmas = this.plano.filter((p) => p.casa).map((p) => ({ casa: p.casa, carta: this.extras.mao[this.cor][p.i], cor: this.cor }));
    if (this.sel === null) { cen.marcar({ fantasmas }); return; }
    const info = CARTAS_INFO[this.extras.mao[this.cor][this.sel]];
    const alvos = this.alvosDe(this.sel);
    cen.marcar({ zona: info.alvo === "zona" ? alvos : [], alvos, tipoAlvo: info.alvo, fantasmas });
  }

  clicarCarta(i) {
    if (!this.pode) return;
    const k = this.plano.findIndex((p) => p.i === i);
    if (k >= 0) { this.plano.splice(k, 1); this.sel = null; tocar("pop"); this.desenhar(); return; }
    if (this.sel === i) { this.sel = null; this.desenhar(); return; }
    const carta = this.extras.mao[this.cor][i];
    const info = CARTAS_INFO[carta];
    if (info.custo > this.sobra) { tocar("erro"); this.piscarEnergia(); return; }
    if (info.alvo === "nenhum") {
      this.plano.push({ i, casa: null });
      this.sel = null;
      tocar("carta");
      this.desenhar();
      return;
    }
    if (!this.alvosDe(i).length) { tocar("erro"); this.sel = null; this.desenhar(); return; }
    this.sel = i;
    tocar("selecionar");
    this.desenhar();
  }

  piscarEnergia() {
    const e = this.$(".mc-energia");
    e.classList.remove("piscando");
    void e.offsetWidth;
    e.classList.add("piscando");
  }

  /** Clique no tabuleiro. Devolve true se a mão usou o clique. */
  clicarCasa(casa) {
    if (this.el.hidden || !this.pode || !this.extras) return false;
    if (this.sel === null) {
      const k = this.plano.findIndex((p) => p.casa === casa);
      if (k < 0) return false;
      this.plano.splice(k, 1); // tocou num fantasma: desfaz
      tocar("pop");
      this.desenhar();
      return true;
    }
    if (this.alvosDe(this.sel).includes(casa)) {
      this.plano.push({ i: this.sel, casa });
      tocar("carta");
    }
    this.sel = null;
    this.desenhar();
    return true;
  }

  async enviar() {
    if (!this.pode || !this.aoEnviar) return;
    const jogada = { cartas: this.plano.map(({ i, casa }) => (casa ? { i, casa } : { i })) };
    const ok = await this.aoEnviar(jogada);
    if (ok !== false) { tocar("confirmar"); this.plano = []; this.sel = null; }
  }
}

/* ===================================================================== regras */

export function abrirRegrasClashing() {
  const item = (c) => {
    const i = CARTAS_INFO[c];
    return `<li><span class="mc-carta mini ${PECAS.has(c) ? "peca" : "feitico"}"><span class="mc-custo">${i.custo}</span>${arteCarta(c, "brancas")}</span><div><b>${i.nome}</b><small>${i.poder}.</small></div></li>`;
  };
  abrirModal({
    titulo: "🃏 Clashing",
    classe: "modal-regras",
    conteudo: `<div class="regras-rpg">
      <ul>
        <li>Cada lado começa só com o <b>Rei</b>, que aguenta <b>3 golpes</b>, e <b>3 cartas</b>.</li>
        <li>Na rodada, os dois escolhem as cartas <b>ao mesmo tempo e em segredo</b> e tocam em <b>Pronto</b> — ninguém espera o outro. Com os dois prontos, as peças se movem. Peças só entram nas suas <b>3 primeiras fileiras</b>.</li>
        <li>As cartas custam <b>energia ⚡</b>: você ganha +2 por rodada (máx. 10) e o que sobrar fica guardado.</li>
        <li>Depois, <b>as peças lutam sozinhas</b>: cada uma age uma vez, andando como no xadrez. Elas golpeiam o Rei inimigo, defendem o seu e capturam quando vale a pena.</li>
        <li>Peças invocadas só começam a agir na <b>rodada seguinte</b> (menos o Cavalo).</li>
        <li>Os <b>números nas peças</b> mostram a ordem de ação: os lados se revezam (quem começa troca a cada rodada) e, de cada lado, age primeiro quem está mais perto do Rei inimigo. A Dama tem dois números.</li>
        <li>A peça que acerta o Rei <b>tira 1 de vida e some</b>. Rei sem vida perde; os dois juntos, empate.</li>
        <li>No fim de cada rodada, cada um compra 1 carta (mão de até 6).</li>
      </ul>
      <p class="rotulo">Peças</p>
      <ul class="clash-cartas-lista">${["p", "n", "b", "r", "q"].map(item).join("")}</ul>
      <p class="rotulo">Feitiços</p>
      <ul class="clash-cartas-lista">${["escudo", "muralha", "raio", "cura"].map(item).join("")}</ul>
    </div>`,
    botoes: [{ texto: "Ao combate!", valor: true, classe: "primario" }],
  });
}
