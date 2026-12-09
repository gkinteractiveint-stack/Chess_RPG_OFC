/**
 * tabuleiro.js — Tabuleiro interativo próprio (HTML/CSS + SVG), sem dependências.
 *
 * Não conhece chess.js nem a variante: recebe um mapa genérico { casa: {cor, tipo} }
 * e pergunta as jogadas legais por callback. Por isso serve para o clássico e para
 * a sua variante futura (inclusive com outro número de colunas/linhas).
 *
 * Como as animações funcionam:
 *  - Cada peça é um elemento persistente posicionado por variáveis CSS (--x, --y).
 *    Mudar a casa = mudar --x/--y → a transição CSS faz a peça DESLIZAR.
 *  - render() compara o mapa antigo com o novo (diff) e descobre sozinho:
 *    peça que andou (desliza), peça que sumiu (captura → explosão), peça nova
 *    (surge com pop) e até a torre do roque (pareando peças iguais que sumiram/apareceram).
 *  - Duas camadas por peça: .peca (posição/arrasto) e .peca-corpo (escala, pop,
 *    tremedeira). Assim as animações nunca brigam pela mesma propriedade transform.
 *
 * Opções:
 *   colunas, linhas
 *   jogadasLegais(casa)         → [{de, para, captura, promocao, opcoesPromocao}]
 *   podeSelecionar(casa, peca)  → bool  (de quem é a vez / quem sou eu)
 *   aoJogar({de, para, promocao}) → bool | Promise<bool>  (false = rejeitada, peça volta)
 *   aoInspecionar(casa, peca)   → tocou numa peça (sua ou não) — opcional
 *
 * Peças com { hp, hpMax } (modo RPG) ganham uma barrinha de vida quando feridas.
 */
import { svgPeca } from "./pecas.js";
import { CenarioBombing } from "./bombingUI.js";
import { CenarioClashing } from "./clashingUI.js";
import { explosao, respingo } from "./efeitos.js";
import { tocar } from "./som.js";
import { CONFIG } from "../config.js";

const LETRAS = "abcdefghijklmnopqrstuvwxyz";

export class Tabuleiro {
  constructor(raiz, opcoes = {}) {
    this.raiz = raiz;
    this.op = opcoes;
    this.colunas = opcoes.colunas ?? 8;
    this.linhas = opcoes.linhas ?? 8;
    this.orientacao = "brancas";
    this.mapa = {};          // casa → {cor, tipo}
    this.els = {};           // casa → elemento .peca
    this.casasEls = {};      // casa → elemento .casa
    this.selecionada = null;
    this.legais = [];
    this.bloqueado = false;
    this.casaXeque = null;
    this.elXeque = null;
    this.ultimo = null;
    this.drag = null;
    this.promovendo = false;
    this.nevoa = null;       // Névoa: { cor, visao(mapa, cor) } — só a cor enxerga o que as peças alcançam
    this.visiveis = null;    // Set de casas visíveis (null = tudo)
    this.mapaCompleto = {};
    this.montar();
  }

  /* ------------------------------------------------------------ montagem */

  montar() {
    this.raiz.innerHTML = "";
    const el = document.createElement("div");
    el.className = `tabuleiro${this.colunas !== 8 || this.linhas !== 8 ? " tab-grande" : ""}`;
    el.style.setProperty("--cols", this.colunas);
    el.style.setProperty("--rows", this.linhas);
    el.style.setProperty("--anim", `${CONFIG.ANIMACAO_MS}ms`);
    el.innerHTML = `
      <div class="tab-casas"></div>
      <div class="tab-cenario"></div>
      <div class="tab-clash"></div>
      <div class="tab-marcas"></div>
      <div class="tab-pecas"></div>
      <div class="tab-efeitos"></div>`;
    this.raiz.appendChild(el);
    this.el = el;
    this.camCasas = el.querySelector(".tab-casas");
    this.camMarcas = el.querySelector(".tab-marcas");
    this.camPecas = el.querySelector(".tab-pecas");
    this.camEfeitos = el.querySelector(".tab-efeitos");
    this.cenario = new CenarioBombing(this, el.querySelector(".tab-cenario"));
    this.clash = new CenarioClashing(this, el.querySelector(".tab-clash"));
    this.desenharCasas();
    // comprou/equipou outro estilo de peças na loja: redesenha as peças na hora
    document.addEventListener("visual-mudou", () => {
      if (!this.camPecas.isConnected) return;
      for (const p of this.camPecas.querySelectorAll(".peca")) p.firstElementChild.innerHTML = svgPeca(p.dataset.tipo);
    });

    el.addEventListener("pointerdown", (e) => this.aoPressionar(e));
    el.addEventListener("pointermove", (e) => this.aoMover(e));
    el.addEventListener("pointerup", (e) => this.aoSoltar(e));
    el.addEventListener("pointercancel", (e) => this.aoSoltar(e, true));
    el.addEventListener("pointerleave", () => this.marcarPairando(null));
    el.addEventListener("contextmenu", (e) => e.preventDefault());
  }

  desenharCasas() {
    this.camCasas.innerHTML = "";
    this.casasEls = {};
    for (let y = 0; y < this.linhas; y++) {
      for (let x = 0; x < this.colunas; x++) {
        const casa = this.casaEm(x, y);
        const d = document.createElement("div");
        const { col, lin } = this.partes(casa);
        d.className = `casa ${(col + lin) % 2 === 0 ? "escura" : "clara"}`;
        d.dataset.casa = casa;
        if (this.visiveis && !this.visiveis.has(casa)) d.classList.add("nevoa");
        if (y === this.linhas - 1) d.insertAdjacentHTML("beforeend", `<span class="coord coord-col">${LETRAS[col]}</span>`);
        if (x === 0) d.insertAdjacentHTML("beforeend", `<span class="coord coord-lin">${lin + 1}</span>`);
        this.camCasas.appendChild(d);
        this.casasEls[casa] = d;
      }
    }
  }

  /* ------------------------------------------------------------ coordenadas */

  /** "e4" → { col: 4, lin: 3 } (índices a partir de 0). */
  partes(casa) {
    return { col: LETRAS.indexOf(casa[0]), lin: parseInt(casa.slice(1), 10) - 1 };
  }

  /** Casa → posição visual (x da esquerda, y do topo), respeitando a orientação. */
  xy(casa) {
    const { col, lin } = this.partes(casa);
    return this.orientacao === "brancas"
      ? { x: col, y: this.linhas - 1 - lin }
      : { x: this.colunas - 1 - col, y: lin };
  }

  casaEm(x, y) {
    const col = this.orientacao === "brancas" ? x : this.colunas - 1 - x;
    const lin = this.orientacao === "brancas" ? this.linhas - 1 - y : y;
    return `${LETRAS[col]}${lin + 1}`;
  }

  casaDoPonto(e) {
    const r = this.el.getBoundingClientRect();
    const x = Math.floor(((e.clientX - r.left) / r.width) * this.colunas);
    const y = Math.floor(((e.clientY - r.top) / r.height) * this.linhas);
    if (x < 0 || y < 0 || x >= this.colunas || y >= this.linhas) return null;
    return this.casaEm(x, y);
  }

  /** Centro da casa em % (para efeitos). */
  centro(casa) {
    const { x, y } = this.xy(casa);
    return { x: ((x + 0.5) / this.colunas) * 100, y: ((y + 0.5) / this.linhas) * 100 };
  }

  distancia(a, b) {
    const pa = this.partes(a), pb = this.partes(b);
    return Math.hypot(pa.col - pb.col, pa.lin - pb.lin);
  }

  /* ------------------------------------------------------------ peças */

  criarEl(casa, peca) {
    const el = document.createElement("div");
    el.className = `peca ${peca.cor}`;
    el.dataset.tipo = peca.tipo;
    el.dataset.cor = peca.cor;
    el.innerHTML = `<div class="peca-corpo">${svgPeca(peca.tipo)}</div><div class="vida"><i></i></div>`;
    this.posicionar(el, casa);
    this.camPecas.appendChild(el);
    return el;
  }

  posicionar(el, casa) {
    const { x, y } = this.xy(casa);
    el.style.setProperty("--x", x);
    el.style.setProperty("--y", y);
    el.dataset.casa = casa;
  }

  /** Reinicia uma animação CSS por classe (funciona mesmo se já estiver aplicada). */
  animar(el, classe) {
    if (!el) return;
    el.classList.remove(classe);
    void el.offsetWidth; // força reflow para reiniciar a animação
    el.classList.add(classe);
    el.addEventListener("animationend", () => el.classList.remove(classe), { once: true });
  }

  moverEl(el, casa, peca, animar = true) {
    el.classList.remove("arrastando", "selecionada", "pairando");
    el.style.transform = "";
    if (animar) el.classList.add("movendo");
    else el.classList.add("sem-transicao");
    this.posicionar(el, casa);
    clearTimeout(el._t);
    const aoChegar = () => {
      el.classList.remove("movendo", "sem-transicao");
      const corpo = el.firstElementChild;
      if (el.dataset.tipo !== peca.tipo) {
        // Promoção: troca o desenho com um "pop" brilhante.
        el.dataset.tipo = peca.tipo;
        corpo.innerHTML = svgPeca(peca.tipo);
        this.animar(corpo, "promover");
        const c = this.centro(casa);
        explosao(this.camEfeitos, c.x, c.y, "ouro", 22);
      } else if (animar) {
        this.animar(corpo, "pousar");
      }
    };
    if (animar) el._t = setTimeout(aoChegar, CONFIG.ANIMACAO_MS);
    else requestAnimationFrame(aoChegar);
  }

  capturarEl(el, casa) {
    el.classList.add("sendo-capturada");
    setTimeout(() => {
      el.classList.add("capturada");
      const c = this.centro(casa);
      explosao(this.camEfeitos, c.x, c.y, el.dataset.cor);
      setTimeout(() => el.remove(), 480);
    }, CONFIG.ANIMACAO_MS * 0.7);
  }

  /**
   * Desenha um novo mapa de peças.
   * @param {object} mapa             { casa: {cor, tipo} }
   * @param {object} [o]
   * @param {{de,para}} [o.lance]     lance que gerou este mapa (anima a peça certa)
   * @param {boolean} [o.animar=true]
   */
  render(mapa, { lance = null, animar = true } = {}) {
    this.limparSelecao();
    this.mapaCompleto = mapa;
    mapa = this.aplicarNevoa(mapa);
    const sobrando = new Map(Object.entries(this.els));
    const novos = {};
    const faltando = [];

    // 1) A peça do lance desliza de "de" para "para".
    if (lance && sobrando.has(lance.de) && mapa[lance.para]) {
      const el = sobrando.get(lance.de);
      sobrando.delete(lance.de);
      novos[lance.para] = el;
      this.moverEl(el, lance.para, mapa[lance.para], animar);
    }

    // 2) Peças que continuam na mesma casa ficam; o resto vai para "faltando".
    for (const [casa, peca] of Object.entries(mapa)) {
      if (novos[casa]) continue;
      const el = sobrando.get(casa);
      if (el && el.dataset.tipo === peca.tipo && el.dataset.cor === peca.cor) {
        novos[casa] = el;
        sobrando.delete(casa);
        this.posicionar(el, casa);
      } else {
        faltando.push(casa);
      }
    }

    // 3) Pareia peças iguais que sumiram e apareceram (torre do roque, reinício...).
    for (const casa of faltando) {
      const peca = mapa[casa];
      let melhor = null, menor = Infinity;
      for (const [c, el] of sobrando) {
        if (el.dataset.tipo !== peca.tipo || el.dataset.cor !== peca.cor) continue;
        const d = this.distancia(c, casa);
        if (d < menor) { menor = d; melhor = c; }
      }
      if (melhor) {
        const el = sobrando.get(melhor);
        sobrando.delete(melhor);
        novos[casa] = el;
        this.moverEl(el, casa, peca, animar);
      } else {
        const el = this.criarEl(casa, peca);
        novos[casa] = el;
        if (animar) this.animar(el.firstElementChild, "surgir");
      }
    }

    // 4) O que sobrou foi capturado — ou, na névoa, só sumiu de vista.
    for (const [casa, el] of sobrando) {
      if (!animar) el.remove();
      else if (this.foiCapturada(el, casa, lance)) this.capturarEl(el, casa);
      else this.sumirNaNevoa(el);
    }

    this.els = novos;
    this.mapa = { ...mapa };
    this.atualizarVidas(mapa);
  }

  /* ------------------------------------------------------------ névoa */

  /**
   * Liga a névoa do ponto de vista de `cor` (null desliga e mostra tudo).
   * `visao(mapa, cor)` devolve o Set de casas que essa cor enxerga.
   */
  definirNevoa(cor, visao) {
    const novo = cor && visao ? { cor, visao } : null;
    if ((novo?.cor || null) === (this.nevoa?.cor || null)) { this.nevoa = novo; return; }
    this.nevoa = novo;
    this.el.classList.toggle("com-nevoa", Boolean(novo));
    this.render(this.mapaCompleto, { animar: false });
    this.definirUltimoLance(this.ultimo);
  }

  /** Esconde as peças inimigas que estão na névoa e pinta as casas encobertas. */
  aplicarNevoa(mapa) {
    if (!this.nevoa) {
      if (this.visiveis) { this.visiveis = null; for (const c of Object.values(this.casasEls)) c.classList.remove("nevoa"); }
      return mapa;
    }
    const vis = this.nevoa.visao(mapa, this.nevoa.cor);
    this.visiveis = vis;
    for (const [casa, c] of Object.entries(this.casasEls)) c.classList.toggle("nevoa", !vis.has(casa));
    const r = {};
    for (const [casa, p] of Object.entries(mapa)) if (p.cor === this.nevoa.cor || vis.has(casa)) r[casa] = p;
    return r;
  }

  /** Na névoa, uma peça inimiga que some pode só ter ido para onde você não vê. */
  foiCapturada(el, casa, lance) {
    if (!this.nevoa || el.dataset.cor === this.nevoa.cor) return true;
    if (!lance?.captura) return false;
    if (casa === lance.para) return true;
    const { col: cDe, lin: lDe } = this.partes(lance.de), { col: cPara } = this.partes(lance.para);
    const ep = this.partes(casa);
    return ep.lin === lDe && ep.col === cPara && Math.abs(cDe - cPara) === 1; // en passant
  }

  sumirNaNevoa(el) {
    el.classList.add("sumindo-nevoa");
    setTimeout(() => el.remove(), 450);
  }

  /** Barrinhas de vida (modo RPG): só aparecem nas peças feridas. */
  atualizarVidas(mapa) {
    for (const [casa, el] of Object.entries(this.els)) {
      const p = mapa[casa];
      el.classList.toggle("com-escudo", Boolean(p?.escudo));
      if (!p?.hpMax) { el.classList.remove("ferida"); continue; }
      const k = Math.max(0, p.hp / p.hpMax);
      el.style.setProperty("--vida", k);
      el.dataset.vida = k > 0.5 ? "alta" : k > 0.25 ? "media" : "baixa";
      el.classList.toggle("ferida", p.hp < p.hpMax);
    }
  }

  /**
   * Anuncia um confronto: casas das equipes brilham (vermelho = ataque,
   * azul = defesa) e espadas cruzadas giram sobre a peça atacada. null limpa.
   */
  marcarConfronto(p) {
    this.camCasas.querySelectorAll(".equipe-ataque, .equipe-defesa").forEach((c) => c.classList.remove("equipe-ataque", "equipe-defesa"));
    this.camEfeitos.querySelectorAll(".espadas-confronto").forEach((e) => e.remove());
    if (!p?.equipes) return;
    for (const m of p.equipes.atacantes) this.casasEls[m.casa]?.classList.add("equipe-ataque");
    for (const m of p.equipes.defensores) this.casasEls[m.casa]?.classList.add("equipe-defesa");
    const { x, y } = this.xy(p.alvo);
    const e = document.createElement("div");
    e.className = "espadas-confronto";
    e.textContent = "⚔️";
    e.style.setProperty("--x", x);
    e.style.setProperty("--y", y);
    this.camEfeitos.appendChild(e);
  }

  /** Peças caem do céu, fileira por fileira (início de partida). */
  animarEntrada() {
    for (const el of Object.values(this.els)) {
      const y = +el.style.getPropertyValue("--y");
      const x = +el.style.getPropertyValue("--x");
      const corpo = el.firstElementChild;
      corpo.style.animationDelay = `${(y < this.linhas / 2 ? y : this.linhas - 1 - y) * 90 + x * 35}ms`;
      this.animar(corpo, "cair");
      corpo.addEventListener("animationend", () => { corpo.style.animationDelay = ""; }, { once: true });
    }
  }

  /* ------------------------------------------------------------ destaques */

  definirOrientacao(cor) {
    if (cor === this.orientacao) return;
    this.orientacao = cor;
    this.limparSelecao();
    this.desenharCasas();
    for (const [casa, el] of Object.entries(this.els)) {
      el.classList.add("movendo");
      this.posicionar(el, casa);
      setTimeout(() => el.classList.remove("movendo"), CONFIG.ANIMACAO_MS * 2);
    }
    this.cenario.reposicionar();
    this.clash.reposicionar();
    this.el.classList.add("girando");
    setTimeout(() => this.el.classList.remove("girando"), 600);
    this.definirUltimoLance(this.ultimo);
    const x = this.casaXeque; this.casaXeque = null; this.definirXeque(x, 0);
  }

  definirUltimoLance(lance) {
    this.ultimo = lance;
    this.camCasas.querySelectorAll(".ultimo").forEach((c) => c.classList.remove("ultimo"));
    if (!lance) return;
    for (const casa of [lance.de, lance.para]) {
      if (!this.visiveis || this.visiveis.has(casa)) this.casasEls[casa]?.classList.add("ultimo");
    }
  }

  /**
   * Rei em xeque: ele TREME de medo, uma exclamação vermelha gira na cabeça
   * dele e uma gotinha de suor escorre. A casa pulsa em vermelho.
   */
  definirXeque(casa, atraso = CONFIG.ANIMACAO_MS) {
    if (casa === this.casaXeque) return;
    // Remove o xeque anterior (o rei pode ter fugido para outra casa).
    if (this.elXeque) {
      this.elXeque.classList.remove("em-xeque");
      this.elXeque.querySelectorAll(".alerta-xeque, .gota-suor").forEach((n) => n.remove());
    }
    this.camCasas.querySelectorAll(".casa-xeque").forEach((c) => c.classList.remove("casa-xeque"));
    this.casaXeque = casa;
    this.elXeque = null;
    if (!casa) return;
    clearTimeout(this._tXeque);
    this._tXeque = setTimeout(() => {
      if (this.casaXeque !== casa) return;
      const el = this.els[casa];
      this.casasEls[casa]?.classList.add("casa-xeque");
      if (!el) return;
      this.elXeque = el;
      el.classList.add("em-xeque");
      el.insertAdjacentHTML("beforeend",
        `<div class="alerta-xeque"><span>!</span></div><i class="gota-suor"></i><i class="gota-suor g2"></i>`);
    }, atraso);
  }

  /** Destaca a peça que outro jogador (bot / adversário online) vai mover. */
  anunciar(casa) {
    const el = this.els[casa];
    if (!el) return;
    this.casasEls[casa]?.classList.add("casa-anuncio");
    setTimeout(() => this.casasEls[casa]?.classList.remove("casa-anuncio"), 500);
    this.animar(el.firstElementChild, "pop");
  }

  /** Rei levou mate: tomba. */
  definirMate(casa) {
    setTimeout(() => {
      const el = this.els[casa];
      if (!el) return;
      el.querySelectorAll(".alerta-xeque, .gota-suor").forEach((n) => n.remove());
      el.classList.remove("em-xeque");
      el.classList.add("derrotado");
    }, CONFIG.ANIMACAO_MS + 500);
  }

  limparFim() {
    this.camPecas.querySelectorAll(".derrotado").forEach((e) => e.classList.remove("derrotado"));
  }

  bloquear(sim) {
    this.bloqueado = sim;
    this.el.classList.toggle("bloqueado", sim);
    if (sim) this.limparSelecao();
  }

  /* ------------------------------------------------------------ seleção */

  selecionar(casa) {
    this.limparSelecao();
    this.selecionada = casa;
    this.legais = this.op.jogadasLegais?.(casa) || [];
    const el = this.els[casa];
    if (el) {
      el.classList.add("selecionada");
      this.animar(el.firstElementChild, "pop");
    }
    this.casasEls[casa]?.classList.add("casa-selecionada");
    this.mostrarMarcas(casa);
    tocar("selecionar");
  }

  /** Rotas possíveis em verde, aparecendo em onda a partir da peça. */
  mostrarMarcas(origem) {
    this.camMarcas.innerHTML = "";
    const ordenadas = [...this.legais].sort((a, b) => this.distancia(origem, a.para) - this.distancia(origem, b.para));
    ordenadas.forEach((l, i) => {
      const { x, y } = this.xy(l.para);
      const m = document.createElement("div");
      m.className = `marca ${l.captura ? "marca-captura" : "marca-ponto"}${l.promocao ? " marca-promocao" : ""}${l.tipo ? ` marca-${l.tipo}` : ""}${l.bomba ? " marca-bomba" : ""}`;
      m.style.setProperty("--x", x);
      m.style.setProperty("--y", y);
      m.style.animationDelay = `${i * 28}ms`;
      m.dataset.casa = l.para;
      m.innerHTML = "<i></i>";
      this.camMarcas.appendChild(m);
    });
  }

  limparSelecao() {
    if (this.selecionada) {
      this.els[this.selecionada]?.classList.remove("selecionada");
      this.casasEls[this.selecionada]?.classList.remove("casa-selecionada");
    }
    this.camMarcas.innerHTML = "";
    this.camCasas.querySelectorAll(".casa-alvo").forEach((c) => c.classList.remove("casa-alvo"));
    this.selecionada = null;
    this.legais = [];
  }

  marcarPairando(casa) {
    if (this._pairando === casa) return;
    this.els[this._pairando]?.classList.remove("pairando");
    this._pairando = casa;
    if (casa) this.els[casa]?.classList.add("pairando");
  }

  /* ------------------------------------------------------------ ponteiro (mouse + toque) */

  aoPressionar(e) {
    if (e.button > 0 || this.bloqueado || this.promovendo) return;
    const casa = this.casaDoPonto(e);
    if (!casa) return;
    const c = this.centro(casa);
    respingo(this.camEfeitos, c.x, c.y);
    // Clashing: a mão de cartas usa o clique (escolher a casa da carta).
    if (this.op.aoClicarCasa?.(casa)) return;

    // Clique numa rota verde → joga.
    if (this.selecionada && this.legais.some((l) => l.para === casa)) {
      this.tentarJogar(this.selecionada, casa);
      return;
    }
    const peca = this.mapa[casa];
    if (peca) this.op.aoInspecionar?.(casa, peca);
    if (peca && this.op.podeSelecionar?.(casa, peca)) {
      const jaSelecionada = this.selecionada === casa;
      if (!jaSelecionada) this.selecionar(casa);
      this.drag = { casa, el: this.els[casa], x0: e.clientX, y0: e.clientY, ativo: false, jaSelecionada, id: e.pointerId };
      try { this.el.setPointerCapture(e.pointerId); } catch { /* ok */ }
      e.preventDefault();
      return;
    }
    if (peca) this.animar(this.els[casa]?.firstElementChild, "negar"); // "não pode mexer em mim!"
    this.limparSelecao();
  }

  aoMover(e) {
    const d = this.drag;
    if (!d) {
      if (e.pointerType === "mouse" && !this.bloqueado) {
        const casa = this.casaDoPonto(e);
        const peca = casa && this.mapa[casa];
        this.marcarPairando(peca && this.op.podeSelecionar?.(casa, peca) ? casa : null);
        this.el.style.cursor = peca && this.op.podeSelecionar?.(casa, peca) ? "grab" : "";
      }
      return;
    }
    if (e.pointerId !== d.id || !d.el) return;
    if (!d.ativo) {
      if (Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 6) return;
      d.ativo = true;
      d.el.classList.add("arrastando");
      this.el.style.cursor = "grabbing";
    }
    const r = this.el.getBoundingClientRect();
    const w = r.width / this.colunas, h = r.height / this.linhas;
    d.el.style.transform = `translate(${e.clientX - r.left - w / 2}px, ${e.clientY - r.top - h / 2}px)`;
    const alvo = this.casaDoPonto(e);
    if (alvo !== d.alvo) {
      this.casasEls[d.alvo]?.classList.remove("casa-alvo");
      d.alvo = alvo;
      if (alvo && this.legais.some((l) => l.para === alvo)) this.casasEls[alvo]?.classList.add("casa-alvo");
    }
  }

  aoSoltar(e, cancelado = false) {
    const d = this.drag;
    if (!d || e.pointerId !== d.id) return;
    this.drag = null;
    this.el.style.cursor = "";
    this.casasEls[d.alvo]?.classList.remove("casa-alvo");
    if (d.ativo) {
      const alvo = cancelado ? null : this.casaDoPonto(e);
      if (alvo && alvo !== d.casa && this.legais.some((l) => l.para === alvo)) {
        this.tentarJogar(d.casa, alvo);
      } else {
        this.voltar(d.el);
      }
    } else if (d.jaSelecionada) {
      this.limparSelecao(); // segundo clique na mesma peça desmarca
    }
  }

  /** Peça volta deslizando para a casa de origem. */
  voltar(el) {
    if (!el) return;
    el.classList.remove("arrastando");
    el.style.transform = "";
  }

  async tentarJogar(de, para) {
    const legal = this.legais.find((l) => l.para === para);
    const el = this.els[de];
    if (!legal) return;
    let promocao;
    if (legal.promocao) {
      this.voltar(el);
      this.limparSelecao();
      promocao = await this.escolherPromocao(para, this.mapa[de].cor, legal.opcoesPromocao);
      if (!promocao) return;
    }
    this.limparSelecao();
    // Variantes podem mandar a jogada pronta (ex.: Bombing: { de, para, bomba }).
    const jogada = legal.jogada ? { ...legal.jogada } : promocao ? { de, para, promocao } : { de, para };
    const ok = await this.op.aoJogar?.(jogada);
    if (ok === false && this.els[de] === el) {
      this.voltar(el);
      this.animar(el?.firstElementChild, "negar");
      tocar("erro");
    }
  }

  /** Mini-menu de promoção que brota da casa de destino. */
  escolherPromocao(para, cor, opcoes = ["q", "r", "b", "n"]) {
    this.promovendo = true;
    return new Promise((resolver) => {
      const { x, y } = this.xy(para);
      const deCima = y < this.linhas / 2;
      const fundo = document.createElement("div");
      fundo.className = "promocao-fundo";
      const caixa = document.createElement("div");
      caixa.className = `promocao-caixa ${deCima ? "de-cima" : "de-baixo"}`;
      caixa.style.setProperty("--x", x);
      opcoes.forEach((tipo, i) => {
        const b = document.createElement("button");
        b.className = `promocao-opcao peca-estatica ${cor}`;
        b.style.animationDelay = `${i * 60}ms`;
        b.innerHTML = svgPeca(tipo);
        b.title = { q: "Dama", r: "Torre", b: "Bispo", n: "Cavalo", a: "Arcebispo", c: "Chanceler", d: "Dragão" }[tipo] || tipo;
        b.addEventListener("pointerdown", (ev) => { ev.stopPropagation(); fechar(tipo); });
        caixa.appendChild(b);
      });
      const fechar = (valor) => {
        this.promovendo = false;
        fundo.remove();
        resolver(valor);
      };
      fundo.addEventListener("pointerdown", (ev) => { ev.stopPropagation(); fechar(null); });
      fundo.appendChild(caixa);
      this.el.appendChild(fundo);
      tocar("pop");
    });
  }
}
