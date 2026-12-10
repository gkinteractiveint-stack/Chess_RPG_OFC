/**
 * painelPartida.js — Tudo o que fica em volta do tabuleiro: cartões dos jogadores
 * (nome, relógio, peças capturadas, vantagem material), faixa de status e histórico.
 *
 * Só exibe dados; não decide nada. O mesmo painel serve para a partida local
 * (Etapa 1) e para a online (Etapa 2+), onde os dados vêm do host.
 */
import { svgPeca } from "./pecas.js";
import { restante, formatarTempo, relogioLivre } from "../jogo/relogio.js";
import { CONFIG } from "../config.js";
import { tocar } from "./som.js";

/** Valor material para o "+N" ao lado das capturas (tipos desconhecidos valem 0). */
const VALOR = { p: 1, n: 3, b: 3, d: 4, r: 5, a: 7, c: 8, q: 9 };
const ORDEM_EXIBICAO = ["q", "c", "a", "r", "d", "b", "n", "p"];

const $ = (sel, raiz = document) => raiz.querySelector(sel);

export class PainelPartida {
  /** @param {HTMLElement} raiz  o elemento #tela-partida */
  constructor(raiz) {
    this.raiz = raiz;
    this.cartoes = { topo: $("#jogador-topo", raiz), base: $("#jogador-base", raiz) };
    this.status = $("#status", raiz);
    this.historico = $("#historico", raiz);
    this.orientacao = "brancas";
    this.nomes = { brancas: "Brancas", pretas: "Pretas" };
    this.ultimoSegundo = null;
    this.qtdLances = 0;
  }

  /** Cartão de baixo = cor da orientação (quem "está sentado" na frente da tela). */
  corDe(posicao) {
    const outra = this.orientacao === "brancas" ? "pretas" : "brancas";
    return posicao === "base" ? this.orientacao : outra;
  }
  cartaoDe(cor) { return this.corDe("base") === cor ? this.cartoes.base : this.cartoes.topo; }

  /**
   * @param {{brancas?:string, pretas?:string}} nomes
   * @param {{bot?: string, avatares?: object}} [o]  cor do bot (ganha selo 🤖) e
   *        avatares (HTML de avatarHtml(): emoji ou foto) por cor — o do jogador vem do perfil
   */
  definirJogadores(nomes, { bot = null, avatares = {} } = {}) {
    this.nomes = { ...this.nomes, ...nomes };
    this.corBot = bot;
    this.avatares = avatares;
    this.desenharCartoes();
  }

  /** Bolinhas "pensando…" no cartão de uma cor (null = ninguém). */
  definirPensando(cor) {
    this.pensando = cor;
    for (const c of Object.values(this.cartoes)) c.classList.toggle("pensando", c.dataset.cor === cor);
  }

  definirOrientacao(cor) {
    this.orientacao = cor;
    this.desenharCartoes();
  }

  desenharCartoes() {
    for (const pos of ["topo", "base"]) {
      const cor = this.corDe(pos);
      const c = this.cartoes[pos];
      c.dataset.cor = cor;
      c.innerHTML = `
        ${this.avatares?.[cor] ? `<div class="avatar avatar-emoji"><span></span></div>`
          : `<div class="avatar peca-estatica ${cor}">${svgPeca("k")}${this.corBot === cor ? `<span class="selo-bot">🤖</span>` : ""}</div>`}
        <div class="jogador-info">
          <div class="jogador-nome"><span></span><span class="bolhas" aria-label="pensando"><i></i><i></i><i></i></span></div>
          <div class="capturas"></div>
          <div class="rpg-contra" hidden></div>
        </div>
        <div class="relogio"><span class="relogio-icone">⏱</span><span class="relogio-tempo">--:--</span></div>`;
      $(".jogador-nome span", c).textContent = this.nomes[cor]; // textContent: nomes vêm de usuários
      // innerHTML: o avatar vem só do perfil deste aparelho (avatarHtml), nunca da rede
      if (this.avatares?.[cor]) $(".avatar-emoji span", c).innerHTML = this.avatares[cor];
      c.classList.toggle("pensando", this.pensando === cor);
      c.classList.remove("entrar"); void c.offsetWidth; c.classList.add("entrar");
    }
    if (this._ultimasPecas) this.atualizarCapturas(this._ultimasPecas, this._pecasIniciais);
    this.atualizarRPG(this._extras, false);
  }

  /**
   * Modo RPG: contra-ataques ⚔ de cada lado + bolinhas das investidas
   * que faltam para o próximo. extras = { contra, inv, porContra } ou null.
   */
  atualizarRPG(extras, animar = true) {
    const antes = this._extras;
    this._extras = extras;
    for (const cor of ["brancas", "pretas"]) {
      const el = $(".rpg-contra", this.cartaoDe(cor));
      if (!el) continue;
      if (!extras?.contra) { el.hidden = true; continue; }
      const n = extras.contra[cor];
      const prog = extras.inv[cor] % extras.porContra;
      const pips = Array.from({ length: extras.porContra }, (_, i) => `<i class="${i < prog ? "cheio" : ""}"></i>`).join("");
      const html = `<span class="qtd" title="Contra-ataques disponíveis">⚔ ${n}</span><span class="pips" title="Investidas até o próximo contra-ataque">${pips}</span>`;
      el.hidden = false;
      el.classList.toggle("zero", n === 0);
      if (el.innerHTML !== html) el.innerHTML = html;
      if (animar && antes?.contra && n > antes.contra[cor]) {
        el.classList.remove("ganhou"); void el.offsetWidth; el.classList.add("ganhou");
      }
    }
  }

  /** Atualiza os dois relógios. Chamado ~10x por segundo. */
  atualizarRelogios(relogio, agora = Date.now()) {
    if (!relogio) return;
    const livre = relogioLivre(relogio);
    for (const cor of ["brancas", "pretas"]) {
      const c = this.cartaoDe(cor);
      const caixa = $(".relogio", c);
      if (!caixa) continue;
      const ms = restante(relogio, cor, agora);
      $(".relogio-tempo", c).textContent = livre ? "∞" : formatarTempo(ms);
      const daVez = relogio.ambos || relogio.vezDe === cor;
      const ativo = daVez && (relogio.rodando || livre && relogio.iniciado);
      c.classList.toggle("ativo", daVez);
      caixa.classList.toggle("correndo", ativo && !livre);
      caixa.classList.toggle("critico", !livre && ms < CONFIG.TEMPO_CRITICO_MS && ms > 0);
      caixa.classList.toggle("zerado", !livre && ms <= 0);
      // "tique" a cada segundo no tempo crítico
      if (ativo && !livre && ms < CONFIG.TEMPO_CRITICO_MS && ms > 0) {
        const s = Math.ceil(ms / 1000);
        if (s !== this.ultimoSegundo) { this.ultimoSegundo = s; tocar("tique"); }
      }
    }
  }

  /**
   * Peças capturadas = peças da posição inicial que não estão mais no tabuleiro.
   * Genérico: só compara contagens (funciona para qualquer variante).
   */
  atualizarCapturas(pecas, pecasIniciais) {
    this._ultimasPecas = pecas;
    this._pecasIniciais = pecasIniciais;
    const contar = (mapa) => {
      const c = { brancas: {}, pretas: {} };
      for (const p of Object.values(mapa)) c[p.cor][p.tipo] = (c[p.cor][p.tipo] || 0) + 1;
      return c;
    };
    const ini = contar(pecasIniciais), agora = contar(pecas);
    const material = { brancas: 0, pretas: 0 };
    for (const cor of ["brancas", "pretas"]) {
      for (const [t, n] of Object.entries(agora[cor])) material[cor] += (VALOR[t] || 0) * n;
    }
    for (const cor of ["brancas", "pretas"]) {
      const inimigo = cor === "brancas" ? "pretas" : "brancas";
      const tipos = new Set([...Object.keys(ini[inimigo]), ...ORDEM_EXIBICAO]);
      let html = "";
      for (const t of [...tipos].sort((a, b) => ORDEM_EXIBICAO.indexOf(a) - ORDEM_EXIBICAO.indexOf(b))) {
        const perdidas = Math.max(0, (ini[inimigo][t] || 0) - (agora[inimigo][t] || 0));
        if (!perdidas) continue;
        html += `<span class="grupo-captura">${`<span class="mini-peca peca-estatica ${inimigo}">${svgPeca(t)}</span>`.repeat(perdidas)}</span>`;
      }
      const vantagem = material[cor] - material[inimigo];
      if (vantagem > 0) html += `<span class="vantagem">+${vantagem}</span>`;
      const alvo = $(".capturas", this.cartaoDe(cor));
      if (alvo && alvo.innerHTML !== html) {
        const antes = alvo.querySelectorAll(".mini-peca").length;
        alvo.innerHTML = html;
        // a peça recém-capturada entra com um pop
        const minis = alvo.querySelectorAll(".mini-peca");
        if (minis.length > antes) minis.forEach((m, i) => { if (i >= antes) m.classList.add("nova"); });
      }
    }
  }

  /** Histórico em pares numerados; o último lance fica destacado. */
  atualizarHistorico(sans) {
    const novoLance = sans.length > this.qtdLances;
    this.qtdLances = sans.length;
    let html = "";
    for (let i = 0; i < sans.length; i += 2) {
      const ult = (j) => (j === sans.length - 1 ? " ultimo" : "");
      const nova = (j) => (novoLance && j === sans.length - 1 ? " novo" : "");
      html += `<li><span class="num">${i / 2 + 1}.</span>` +
        `<span class="lance${ult(i)}${nova(i)}">${esc(sans[i])}</span>` +
        `<span class="lance${sans[i + 1] ? ult(i + 1) + nova(i + 1) : " vazio"}">${esc(sans[i + 1] || "")}</span></li>`;
    }
    this.historico.innerHTML = html || `<li class="vazio-hist">Nenhum lance ainda. Brancas começam!</li>`;
    this.historico.scrollTop = this.historico.scrollHeight;
  }

  /** Faixa de status: "Vez das brancas", "Xeque!" etc. */
  definirStatus(texto, tipo = "") {
    if (this.status.textContent === texto && this.status.dataset.tipo === tipo) return;
    this.status.textContent = texto;
    this.status.dataset.tipo = tipo;
    this.status.classList.remove("trocou"); void this.status.offsetWidth; this.status.classList.add("trocou");
  }
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
