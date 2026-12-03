/**
 * telaBatalha.js — A batalha por turnos em "visão lateral": cada lado em
 * fila na diagonal, janelas de comando embaixo, números de dano subindo.
 *
 * Não decide nada: só DESENHA a batalha que vem no estado (regras rpg.js) e
 * avisa o controlador quando o jogador escolhe uma ação (aoComando). Por isso
 * serve igual para partida local, contra o bot e online — cada um passa a
 * batalha nova em sincronizar() sempre que o estado muda.
 *
 * Os eventos da batalha (b.log) são animados um a um, em ordem, numa fila de
 * promessas: mesmo que vários cheguem juntos (bot rápido, rede), nada encavala.
 *
 *   const tela = new TelaBatalha({ aoComando, aoFechar });
 *   tela.sincronizar(batalha, { lado, controla, rotuloEspera });
 *   await tela.ocioso();     // espera as animações pendentes
 *   tela.destruir();         // saiu da partida no meio da luta
 */
import { svgPeca } from "./pecas.js";
import { cenaHtml } from "./cenas.js";
import { equipado } from "../perfil/perfil.js";
import { tocar } from "./som.js";
import { explosao } from "./efeitos.js";
import { tocarBatalha, tocarFanfarra, pararMusica } from "./musica.js";
import { FICHAS, PODERES } from "../regras/rpgDados.js";

const espera = (ms) => new Promise((r) => setTimeout(r, ms));
/** Espera n quadros de tela (requestAnimationFrame). */
const quadros = (n = 1) => new Promise((ok) => { const f = () => (--n <= 0 ? ok() : requestAnimationFrame(f)); requestAnimationFrame(f); });
const oposta = (c) => (c === "brancas" ? "pretas" : "brancas");
const NOME_COR = { brancas: "Brancas", pretas: "Pretas" };
const FEMININO = new Set(["r", "q"]);

/** Torre e Dama são femininas ("sua Dama", "a Torre"). */
export const ehFeminino = (tipo) => FEMININO.has(tipo);

/** "Cavalo branco", "Torre preta"... */
export function nomeUnidade(tipo, cor) {
  const fem = FEMININO.has(tipo);
  const adj = cor === "brancas" ? (fem ? "branca" : "branco") : (fem ? "preta" : "preto");
  return `${FICHAS[tipo]?.nome || tipo} ${adj}`;
}

/** Lugares (em % da arena; y = linha dos pés) do lado DIREITO; o esquerdo é espelhado. */
const LUGARES = [{ x: 68, y: 79 }, { x: 82, y: 65 }, { x: 85, y: 95 }];
/** Celular em pé: arena alta → formação mais vertical, acima da janela de comandos. */
const LUGARES_RETRATO = [{ x: 70, y: 62 }, { x: 79, y: 45 }, { x: 81, y: 76 }];
const RETRATO = "(max-aspect-ratio: 4/5)";

export class TelaBatalha {
  /**
   * @param {object} o
   * @param {(acao:{tipo:string, alvo?:number})=>void} o.aoComando
   * @param {(id:number)=>void} [o.aoFechar]  a tela da batalha terminou (fanfarra + saída)
   */
  constructor({ aoComando, aoFechar }) {
    this.aoComando = aoComando;
    this.aoFechar = aoFechar;
    this.raiz = null;
    this.id = null;
    this.fila = Promise.resolve();
  }

  get aberta() { return Boolean(this.raiz); }

  /**
   * Mostra/atualiza a batalha. Pode ser chamada quantas vezes quiser.
   * @param {object} b  batalha (estado.pend.b ou estado.ultima)
   * @param {object} o
   * @param {string} o.lado                   cor que fica à DIREITA (a "sua" equipe)
   * @param {(cor:string)=>boolean} o.controla quem pode dar comandos neste aparelho
   * @param {(cor:string)=>string} [o.rotuloEspera]  texto enquanto o outro lado escolhe
   */
  sincronizar(b, o) {
    this.o = o;
    if (this.id !== b.id) {
      if (this.raiz) this.desmontar();
      this.montar(b);
      this.fila = this.intro(b);
    }
    this.b = b;
    this.fila = this.fila.then(() => this.processar()).catch((e) => console.error("[batalha]", e));
  }

  /** Resolve quando todas as animações pedidas até agora terminarem. */
  ocioso() { return this.fila; }

  /** Fecha na hora, sem fanfarra (ex.: saiu da partida). */
  destruir() {
    pararMusica(300);
    this.desmontar();
    this.id = null;
  }

  /* =========================================================== montagem */

  montar(b) {
    this.id = b.id;
    this.mostrados = 0;
    this.encerrando = false;
    this.hp = {};          // vida que está NA TELA (anda junto com as animações)
    this.els = {};
    const raiz = document.createElement("div");
    raiz.className = `batalha pre-intro${b.rei ? " real" : ""}`;
    raiz.setAttribute("role", "dialog");
    raiz.setAttribute("aria-label", "Batalha");
    raiz.innerHTML = `
      <div class="bt-arena">
        <div class="bt-ceu"></div><div class="bt-lua"></div><div class="bt-montes"></div>${cenaHtml(equipado("arena").cena)}
        <div class="bt-chao"></div><div class="bt-brasas"></div>
        <div class="bt-unidades"></div>
        <div class="bt-fx"></div>
        <div class="bt-faixa" hidden></div>
        <div class="bt-comandos" hidden></div>
      </div>
      <div class="bt-painel">
        <div class="bt-janela bt-lista bt-lista-esq"></div>
        <div class="bt-janela bt-lista bt-lista-dir"></div>
      </div>
      <div class="bt-intro">
        <div class="bt-lamina"></div><div class="bt-lamina l2"></div>
        <div class="bt-cortina cima"></div><div class="bt-cortina baixo"></div>
        <div class="bt-risco"></div>
        <div class="bt-intro-texto"><small></small><b></b><span></span></div>
        <div class="bt-flash"></div>
      </div>
      <div class="bt-final" hidden></div>`;
    for (let i = 0; i < 14; i++) {
      const e = document.createElement("i");
      e.style.cssText = `--x:${Math.random() * 100}%;--d:${4 + Math.random() * 6}s;--a:${-Math.random() * 8}s;--s:${0.5 + Math.random()}`;
      raiz.querySelector(".bt-brasas").appendChild(e);
    }
    this.raiz = raiz;
    this.arena = raiz.querySelector(".bt-arena");
    this.fx = raiz.querySelector(".bt-fx");
    this.cmd = raiz.querySelector(".bt-comandos");

    const dir = this.o.lado, esq = oposta(dir);
    for (const lado of [esq, dir]) {
      const time = b.u.filter((u) => u.cor === lado).sort((x, y) => Number(y.lider) - Number(x.lider));
      time.forEach((u, i) => this.criarUnidade(u, i, lado === dir ? "direita" : "esquerda"));
    }
    this.desenharListas(b);
    document.body.appendChild(raiz);
    document.body.classList.add("em-batalha");
  }

  criarUnidade(u, i, lado) {
    const p = (matchMedia(RETRATO).matches ? LUGARES_RETRATO : LUGARES)[i];
    const el = document.createElement("div");
    el.className = `bt-unidade ${u.cor} ${lado}${u.lider ? " lider" : ""}`;
    el.dataset.uid = u.uid;
    el.style.setProperty("--x", `${lado === "direita" ? p.x : 100 - p.x}%`);
    el.style.setProperty("--y", `${p.y}%`);
    el.style.setProperty("--ordem", i);
    el.style.zIndex = Math.round(p.y);
    el.innerHTML = `
      <div class="bt-seta-vez">▼</div>
      <div class="bt-seta-alvo">☛</div>
      <div class="bt-hp-mini"><i></i></div>
      <div class="bt-corpo"><div class="bt-sprite peca-estatica ${u.cor}">${svgPeca(u.tipo)}</div></div>
      <div class="bt-sombra"></div>`;
    el.addEventListener("click", () => this.escolheuAlvo?.(u.uid));
    this.raiz.querySelector(".bt-unidades").appendChild(el);
    this.els[u.uid] = el;
    this.hp[u.uid] = u.hp;
    if (u.hp <= 0) el.classList.add("morto");
    this.pintarVida(u.uid, u);
  }

  desmontar() {
    if (!this.raiz) return;
    const r = this.raiz;
    this.raiz = null;
    this.escolheuAlvo = null;
    r.classList.add("saindo");
    setTimeout(() => r.remove(), 500);
    document.body.classList.remove("em-batalha");
  }

  /** Listas de nomes + vida nas janelas de baixo. */
  desenharListas(b) {
    const dir = this.o.lado;
    for (const [sel, cor] of [[".bt-lista-esq", oposta(dir)], [".bt-lista-dir", dir]]) {
      const caixa = this.raiz.querySelector(sel);
      caixa.innerHTML = `<h4>${NOME_COR[cor]}</h4>` + b.u.filter((u) => u.cor === cor).map((u) => `
        <div class="bt-linha" data-uid="${u.uid}">
          <span class="bt-nome">${u.lider ? "★ " : ""}${nomeUnidade(u.tipo, u.cor)}</span>
          <span class="bt-hp-num"></span>
          <span class="bt-hp-barra"><i></i></span>
        </div>`).join("");
    }
    for (const u of b.u) this.pintarVida(u.uid, u);
  }

  pintarVida(uid, u = this.b?.u[uid]) {
    if (!this.raiz || !u) return;
    const hp = this.hp[uid] ?? u.hp;
    const k = Math.max(0, hp / u.hpMax);
    const nivel = k > 0.5 ? "alta" : k > 0.25 ? "media" : "baixa";
    const el = this.els[uid];
    el?.style.setProperty("--vida", k);
    el?.setAttribute("data-vida", nivel);
    const linha = this.raiz.querySelector(`.bt-linha[data-uid="${uid}"]`);
    if (linha) {
      linha.style.setProperty("--vida", k);
      linha.dataset.vida = nivel;
      linha.classList.toggle("caido", hp <= 0);
      linha.querySelector(".bt-hp-num").textContent = `${hp}/${u.hpMax}`;
    }
  }

  /* =========================================================== fluxo */

  async intro(b) {
    const r = this.raiz;
    const esq = b.u.filter((u) => u.cor !== this.o.lado).length;
    const dir = b.u.filter((u) => u.cor === this.o.lado).length;
    const t = r.querySelector(".bt-intro-texto");
    t.querySelector("small").textContent = b.rei ? "👑 O rei entrou na luta 👑" : "Contra-ataque!";
    t.querySelector("b").textContent = b.rei ? "BATALHA REAL" : "CONFRONTO";
    t.querySelector("span").textContent = `${esq} × ${dir}`;
    // Espera o navegador pintar a arena uma vez ANTES de animar: assim o
    // primeiro quadro (o mais pesado) não "come" o começo da animação.
    await quadros(4);
    if (this.raiz !== r) return;
    tocar("choque");
    tocarBatalha(b.rei ? "rei" : "normal");
    r.classList.replace("pre-intro", "intro-ativa");
    await espera(1500);
    if (this.raiz !== r) return;
    // cortinas abrem e as peças entram juntas
    r.classList.remove("intro-ativa");
    r.classList.add("intro-abre", "entrando");
    await espera(600);
    if (this.raiz !== r) return;
    r.classList.remove("intro-abre");
    await espera(350);
    r.classList.remove("entrando");
  }

  async processar() {
    const b = this.b, r = this.raiz;
    if (!r || this.id !== b.id) return;
    this.esconderComandos();
    while (this.mostrados < b.log.length) {
      const ev = b.log[this.mostrados++];
      await this.animarEvento(ev, b);
      if (this.raiz !== r) return;
    }
    if (b.fim) {
      if (this.encerrando) return;
      this.encerrando = true;
      await this.vitoria(b);
      if (this.raiz !== r) return;
      const id = this.id;
      this.desmontar();
      this.aoFechar?.(id);
      return;
    }
    this.mostrarVez(b);
  }

  /** Destaca quem age agora e abre os comandos (se for alguém deste aparelho). */
  mostrarVez(b) {
    const u = b.u[b.ordem[b.i]];
    for (const el of Object.values(this.els)) el.classList.remove("ativa");
    this.raiz.querySelectorAll(".bt-linha").forEach((l) => l.classList.toggle("ativa", +l.dataset.uid === u.uid));
    this.els[u.uid]?.classList.add("ativa");
    for (const x of b.u) this.els[x.uid]?.classList.toggle("defendendo", x.def && x.hp > 0);
    if (this.o.controla(u.cor)) this.abrirComandos(b, u);
    else this.mostrarEspera(u);
  }

  abrirComandos(b, u) {
    const P = PODERES[FICHAS[u.tipo].poder];
    const c = this.cmd;
    c.className = `bt-comandos bt-janela ${u.cor}`;
    c.innerHTML = `
      <div class="bt-cmd-titulo">${nomeUnidade(u.tipo, u.cor)} <small>Rodada ${b.rodada}</small></div>
      <button class="bt-cmd" data-acao="atacar"><span>⚔</span> Atacar</button>
      <button class="bt-cmd" data-acao="poder" ${u.poder ? "disabled" : ""}><span>${P.icone}</span> ${P.nome}${u.poder ? " <em>(usado)</em>" : ""}</button>
      <button class="bt-cmd" data-acao="defender"><span>🛡</span> Defender</button>
      <p class="bt-cmd-dica">${P.desc}</p>`;
    c.hidden = false;
    c.classList.remove("pop"); void c.offsetWidth; c.classList.add("pop");
    tocar("cursor");
    c.querySelectorAll(".bt-cmd").forEach((btn) => {
      btn.addEventListener("pointerenter", () => tocar("cursor"));
      btn.addEventListener("click", () => {
        const acao = btn.dataset.acao;
        const precisaAlvo = acao === "atacar" || (acao === "poder" && P.alvo);
        if (!precisaAlvo) return this.enviar({ tipo: acao });
        const inimigos = b.u.filter((x) => x.cor !== u.cor && x.hp > 0);
        if (inimigos.length === 1) return this.enviar({ tipo: acao, alvo: inimigos[0].uid });
        this.modoAlvo(acao, inimigos, b, u);
      });
    });
  }

  /** Escolha do alvo: toca no inimigo (ou ↩ para voltar). */
  modoAlvo(acao, inimigos, b, u) {
    tocar("confirmar");
    const c = this.cmd;
    c.innerHTML = `<div class="bt-cmd-titulo">Escolha o alvo</div>
      <p class="bt-cmd-dica">Toque num inimigo ☛</p>
      <button class="bt-cmd" data-voltar><span>↩</span> Voltar</button>`;
    for (const x of inimigos) this.els[x.uid]?.classList.add("alvejavel");
    const limpar = () => { for (const el of Object.values(this.els)) el.classList.remove("alvejavel"); this.escolheuAlvo = null; };
    this.escolheuAlvo = (uid) => {
      if (!inimigos.some((x) => x.uid === uid)) return;
      limpar();
      this.enviar({ tipo: acao, alvo: uid });
    };
    c.querySelector("[data-voltar]").addEventListener("click", () => { limpar(); this.abrirComandos(b, u); });
  }

  enviar(acao) {
    tocar("confirmar");
    this.esconderComandos();
    this.aoComando?.(acao);
  }

  mostrarEspera(u) {
    const c = this.cmd;
    c.className = "bt-comandos bt-janela espera";
    const texto = this.o.rotuloEspera?.(u.cor) || "Aguardando…";
    c.innerHTML = `<div class="bt-cmd-titulo">${nomeUnidade(u.tipo, u.cor)}</div><p class="bt-cmd-dica"></p>`;
    c.querySelector("p").textContent = texto;
    c.hidden = false;
  }

  esconderComandos() {
    if (this.cmd) this.cmd.hidden = true;
    for (const el of Object.values(this.els || {})) el.classList.remove("alvejavel");
    this.escolheuAlvo = null;
  }

  /* =========================================================== animações */

  /** Centro de uma unidade em px, relativo à arena. */
  pos(uid, alturaRel = 0.55) {
    const a = this.arena.getBoundingClientRect();
    const r = this.els[uid].querySelector(".bt-sprite").getBoundingClientRect();
    return { x: r.left - a.left + r.width / 2, y: r.top - a.top + r.height * (1 - alturaRel), w: a.width, h: a.height };
  }

  animar(el, classe, ms) {
    if (!el) return espera(0);
    el.classList.remove(classe); void el.offsetWidth; el.classList.add(classe);
    return espera(ms).then(() => el.classList.remove(classe));
  }

  faixa(texto, icone = "") {
    const f = this.raiz.querySelector(".bt-faixa");
    f.textContent = `${icone} ${texto}`.trim();
    f.hidden = false;
    f.classList.remove("pop"); void f.offsetWidth; f.classList.add("pop");
    clearTimeout(this._tFaixa);
    this._tFaixa = setTimeout(() => { f.hidden = true; }, 1500);
  }

  numero(uid, texto, classe) {
    const p = this.pos(uid, 0.9);
    const n = document.createElement("div");
    n.className = `bt-numero ${classe}`;
    n.textContent = texto;
    n.style.left = `${p.x}px`;
    n.style.top = `${p.y}px`;
    this.fx.appendChild(n);
    setTimeout(() => n.remove(), 1400);
  }

  efeito(uid, classe, ms = 700) {
    const p = this.pos(uid);
    const e = document.createElement("div");
    e.className = `bt-efeito ${classe}`;
    e.style.left = `${p.x}px`;
    e.style.top = `${p.y}px`;
    this.fx.appendChild(e);
    setTimeout(() => e.remove(), ms);
  }

  /** Aplica um golpe na tela: corte, tremida, número, morte. */
  async impacto(alvo, b, estilo = "corte") {
    const el = this.els[alvo.uid];
    this.efeito(alvo.uid, estilo, 650);
    if (estilo === "explosao" || estilo === "raio") {
      const p = this.pos(alvo.uid);
      explosao(this.fx, (p.x / p.w) * 100, (p.y / p.h) * 100, estilo === "raio" ? "ouro" : b.u[alvo.uid].cor, 14);
    }
    tocar(alvo.critico ? "critico" : "golpe");
    if (alvo.critico) this.arena.classList.remove("tremor"), void this.arena.offsetWidth, this.arena.classList.add("tremor");
    this.animar(el, "atingido", 450);
    this.hp[alvo.uid] = alvo.hp;
    this.pintarVida(alvo.uid, b.u[alvo.uid]);
    this.numero(alvo.uid, alvo.critico ? `${alvo.dano}!` : String(alvo.dano), alvo.critico ? "critico" : alvo.defendeu ? "defendido" : "dano");
    if (alvo.critico) setTimeout(() => this.raiz && this.numero(alvo.uid, "CRÍTICO", "rotulo"), 120);
    if (alvo.morreu) {
      await espera(380);
      tocar("morte");
      el?.classList.remove("ativa", "defendendo");
      el?.classList.add("morrendo");
      setTimeout(() => el?.classList.add("morto"), 1000);
    }
  }

  async investir(de, para, ms = 560) {
    const a = this.pos(de), b = this.pos(para);
    const el = this.els[de];
    el.style.setProperty("--dx", `${(b.x - a.x) * 0.78}px`);
    el.style.setProperty("--dy", `${(b.y - a.y) * 0.78}px`);
    this.animar(el, "investe", ms);
    await espera(ms * 0.45);
  }

  async animarEvento(ev, b) {
    const ator = b.u[ev.de];
    if (ev.tipo === "fim") return;
    if (ev.tipo === "defender") {
      this.faixa(`${nomeUnidade(ator.tipo, ator.cor)} se defende`, "🛡");
      tocar("escudo");
      this.els[ev.de].classList.add("defendendo");
      this.numero(ev.de, "DEFESA", "rotulo");
      await espera(900);
      return;
    }
    this.els[ev.de].classList.remove("defendendo");
    if (ev.tipo === "atacar") {
      await this.investir(ev.de, ev.alvos[0].uid);
      await this.impacto(ev.alvos[0], b);
      await espera(700);
      return;
    }
    // Poder
    const P = PODERES[ev.poder];
    this.faixa(P.nome, P.icone);
    tocar("magia");
    await this.animar(this.els[ev.de], "conjura", 650);
    if (ev.poder === "estocada") {
      await this.investir(ev.de, ev.alvos[0].uid, 480);
      await this.impacto(ev.alvos[0], b, "estocada");
    } else if (ev.poder === "galope") {
      for (const alvo of ev.alvos) {
        await this.investir(ev.de, alvo.uid, 460);
        await this.impacto(alvo, b, "coice");
        await espera(260);
      }
    } else if (ev.poder === "bombarda" || ev.poder === "tempestade") {
      for (const alvo of ev.alvos) {
        this.impacto(alvo, b, ev.poder === "tempestade" ? "raio" : "explosao");
        await espera(220);
      }
      await espera(400);
    } else {
      // Cura (Luz Sagrada / Grito de Guerra)
      tocar("cura");
      for (const alvo of ev.alvos) {
        this.efeito(alvo.uid, ev.poder === "grito" ? "grito" : "cura", 1100);
        this.hp[alvo.uid] = alvo.hp;
        this.pintarVida(alvo.uid, b.u[alvo.uid]);
        if (alvo.cura) this.numero(alvo.uid, `+${alvo.cura}`, "cura");
        if (alvo.buff) {
          this.els[alvo.uid].classList.add("fortalecido");
          setTimeout(() => this.raiz && this.numero(alvo.uid, "ATK ↑", "rotulo"), 260);
        }
        await espera(160);
      }
    }
    await espera(800);
  }

  /** Fim: vencedores comemoram, fanfarra, e um "Continuar". */
  async vitoria(b) {
    const venc = b.fim.vencedor;
    this.esconderComandos();
    for (const el of Object.values(this.els)) el.classList.remove("ativa", "defendendo");
    for (const u of b.u) if (u.cor === venc && u.hp > 0) this.els[u.uid]?.classList.add("comemora");

    const controlaVenc = this.o.controla(venc), controlaPerd = this.o.controla(oposta(venc));
    const titulo = controlaVenc && !controlaPerd ? "VITÓRIA!" : controlaPerd && !controlaVenc ? "DERROTA…" : `${NOME_COR[venc].toUpperCase()} VENCEM!`;
    const lider = b.u.find((u) => u.lider && u.cor === b.atacante);
    const reiCaiu = b.u.find((u) => u.tipo === "k" && u.hp <= 0);
    let sub;
    if (reiCaiu) sub = `👑 O ${nomeUnidade("k", reiCaiu.cor)} caiu em batalha!`;
    else if (venc === b.atacante && lider.hp > 0) sub = `${nomeUnidade(lider.tipo, lider.cor)} toma a casa ${b.para}`;
    else if (venc === b.atacante) sub = `A casa ${b.alvo} ficou vazia`;
    else sub = `Ataque repelido! ${nomeUnidade(b.u.find((u) => u.lider && u.cor !== b.atacante).tipo, venc)} segura ${b.alvo}`;

    const f = this.raiz.querySelector(".bt-final");
    f.className = `bt-final ${controlaPerd && !controlaVenc ? "derrota" : "vitoria"}`;
    f.innerHTML = `<b></b><p></p><button class="botao primario bt-continuar" hidden>Continuar ▶</button>`;
    f.querySelector("b").textContent = titulo;
    f.querySelector("p").textContent = sub;
    f.hidden = false;

    const fanfarra = tocarFanfarra();
    const r = this.raiz;
    await espera(700);
    if (this.raiz !== r) return;
    const btn = f.querySelector(".bt-continuar");
    btn.hidden = false;
    btn.focus();
    await Promise.race([fanfarra, new Promise((ok) => btn.addEventListener("click", ok, { once: true }))]);
    pararMusica(400);
  }
}
