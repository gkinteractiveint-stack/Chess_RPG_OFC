/**
 * bombingUI.js — O que o modo Bombing desenha além dos Reis:
 *   • CenarioBombing: pilares, caixas, bombas (com contagem), power-ups, fogo,
 *     casas em perigo e a muralha da morte súbita (camada .tab-cenario do tabuleiro);
 *   • BarraBomba: o botão "💣 Soltar bomba" e os poderes de quem joga;
 *   • abrirRegrasBombing(): a janela de regras.
 * Não conhece as regras: só lê o objeto `extras` que bombing.js devolve.
 */
import { CONFIG } from "../config.js";
import { explosao } from "./efeitos.js";
import { tocar } from "./som.js";
import { abrirModal } from "./modal.js";

const NOME_ITEM = { fogo: "Fogo +1", bomba: "Bomba +1", chute: "Chute", luva: "Luva" };

function iconeItem(tipo) {
  return `<span class="bombing-icone bombing-icone-${tipo}" aria-hidden="true"></span>`;
}

const SVG_BOMBA = `<svg class="bomba-svg" viewBox="0 0 64 64" aria-hidden="true">
  <path d="M38 17q5-11 15-9" stroke="#d9b679" stroke-width="3" fill="none" stroke-linecap="round"/>
  <rect x="33" y="13" width="11" height="9" rx="2" transform="rotate(35 38 17)" fill="#56607e"/>
  <circle cx="29" cy="38" r="20" fill="#1a1e30"/>
  <circle cx="29" cy="38" r="20" fill="url(#brilho-bomba)"/>
  <ellipse cx="21" cy="29" rx="6" ry="4" fill="#fff" opacity=".35" transform="rotate(-30 21 29)"/>
  <g class="faisca"><circle cx="53" cy="8" r="5" fill="#ff9f1c"/><circle cx="53" cy="8" r="2.4" fill="#fff6c2"/></g>
</svg>`;
const DEFS = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
  <radialGradient id="brilho-bomba" cx=".35" cy=".32" r=".75"><stop offset="0" stop-color="#7d87ad" stop-opacity=".9"/><stop offset=".5" stop-color="#2b3150" stop-opacity=".4"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>
</defs></svg>`;

export class CenarioBombing {
  /** @param {import("./tabuleiro.js").Tabuleiro} tab */
  constructor(tab, camada) {
    this.tab = tab;
    this.cam = camada;
    this.els = new Map();  // chave → elemento
    this.dados = null;
  }

  posicionar(el, casa) {
    const { x, y } = this.tab.xy(casa);
    el.style.setProperty("--x", x);
    el.style.setProperty("--y", y);
    el.dataset.casa = casa;
  }

  reposicionar() {
    for (const el of this.els.values()) this.posicionar(el, el.dataset.casa);
    this.marcarCasas();
  }

  /** Recebe extras do Bombing (ou null para limpar o tabuleiro de outra variante). */
  atualizar(x) {
    if (!x?.bombing) {
      if (this.dados) {
        this.cam.innerHTML = "";
        this.els.clear();
        this.dados = null;
        this.perigo = null;
        this.anel = null;
        this.tab.el.classList.remove("com-bombing");
        this.marcarCasas();
      }
      return;
    }
    if (!this.dados) {
      this.cam.innerHTML = DEFS;
      this.tab.el.classList.add("com-bombing");
    }
    const novo = Boolean(this.dados && x.ply === this.dados.ply + 1 && x.fx);
    const atraso = novo ? CONFIG.ANIMACAO_MS * 0.6 : 0;
    const fx = novo ? x.fx : null;

    const querer = new Map();
    for (const c of x.pilares) querer.set(`p:${c}`, { casa: c, classe: "bl bl-pilar" });
    for (const c of x.caixas) querer.set(`c:${c}`, { casa: c, classe: "bl bl-caixa" });
    for (const it of x.itens) {
      const nome = NOME_ITEM[it.tipo];
      querer.set(`i:${it.casa}:${it.tipo}`, {
        casa: it.casa,
        classe: `bl bl-item item-${it.tipo}`,
        html: `<span class="bl-item-arte" role="img" aria-label="${nome}" title="${nome}">${iconeItem(it.tipo)}</span>`,
      });
    }
    for (const b of x.bombas) {
      querer.set(`b:${b.id}`, { casa: b.casa, classe: `bl bl-bomba ${b.cor}${b.t <= 1 ? " quase" : ""}`, html: `${SVG_BOMBA}<b class="pavio">${b.t}</b>`, bomba: true });
    }

    // Some o que não existe mais (com a animação certa).
    for (const [chave, el] of this.els) {
      if (querer.has(chave)) continue;
      this.els.delete(chave);
      const tipo = chave[0];
      if (!fx) { el.remove(); continue; }
      if (tipo === "c") this.depois(atraso, () => { el.classList.add("quebrando"); setTimeout(() => el.remove(), 500); });
      else if (tipo === "i" && fx.coletou?.casa === el.dataset.casa) this.depois(CONFIG.ANIMACAO_MS * 0.8, () => { el.classList.add("coletado"); setTimeout(() => el.remove(), 450); });
      else if (tipo === "b" || tipo === "i") this.depois(atraso, () => el.remove());
      else el.remove();
    }

    // Cria o que é novo e atualiza o que mudou.
    for (const [chave, d] of querer) {
      let el = this.els.get(chave);
      if (!el) {
        el = document.createElement("div");
        el.className = d.classe;
        if (d.html) el.innerHTML = d.html;
        this.posicionar(el, d.casa);
        if (fx && chave[0] === "p" && fx.anel.includes(d.casa)) el.classList.add("caindo");
        if (fx && chave[0] === "i") { el.style.visibility = "hidden"; this.depois(atraso + 120, () => { el.style.visibility = ""; this.tab.animar(el, "surgindo"); }); }
        if (fx && chave[0] === "b" && fx.plantou === d.casa) this.tab.animar(el, "plantada");
        this.cam.appendChild(el);
        this.els.set(chave, el);
        continue;
      }
      if (d.bomba) {
        el.className = d.classe;
        el.querySelector(".pavio").textContent = d.html.match(/pavio">(\d+)/)[1];
      }
      if (el.dataset.casa !== d.casa) {
        el.classList.add("voando");
        setTimeout(() => el.classList.remove("voando"), 420);
        this.posicionar(el, d.casa);
      }
    }

    this.perigo = new Map(x.perigo.map((p) => [p.casa, p.t]));
    this.anel = new Set(x.morte.anel);
    this.marcarCasas();
    if (fx) this.animarEfeitos(fx, atraso);
    this.dados = x;
  }

  depois(ms, fn) { if (ms <= 0) fn(); else setTimeout(fn, ms); }

  /** Casas que vão pegar fogo (vermelho pulsando = explode no fim do próximo lance) e a muralha chegando. */
  marcarCasas() {
    for (const [casa, el] of Object.entries(this.tab.casasEls)) {
      const t = this.perigo?.get(casa);
      el.classList.toggle("perigo", t !== undefined && t > 1);
      el.classList.toggle("perigo-ja", t === 1);
      el.classList.toggle("muralha-vindo", Boolean(this.anel?.has(casa)));
    }
  }

  /** Tabuleiro treme (timer próprio: o animationend dos filhos borbulha até aqui). */
  tremer() {
    const el = this.tab.el;
    el.classList.remove("tremendo");
    void el.offsetWidth;
    el.classList.add("tremendo");
    clearTimeout(this._tTremer);
    this._tTremer = setTimeout(() => el.classList.remove("tremendo"), 450);
  }

  animarEfeitos(fx, atraso) {
    if (fx.plantou) tocar("plantar");
    if (fx.chute) setTimeout(() => tocar("chutar"), 60);
    if (fx.coletou) setTimeout(() => tocar("powerup"), CONFIG.ANIMACAO_MS * 0.8);
    if (fx.explosoes.length) {
      this.depois(atraso, () => {
        const centros = new Set(fx.explosoes);
        for (const casa of fx.fogo) {
          const ch = document.createElement("div");
          ch.className = `chama${centros.has(casa) ? " centro" : ""}`;
          this.posicionar(ch, casa);
          ch.style.animationDelay = `${Math.random() * 60}ms`;
          ch.addEventListener("animationend", () => ch.remove());
          this.cam.appendChild(ch);
        }
        for (const casa of fx.explosoes) {
          const c = this.tab.centro(casa);
          explosao(this.tab.camEfeitos, c.x, c.y, "fogo", 14);
        }
        tocar("bomba");
        this.tremer();
      });
    }
    if (fx.anel.length) this.depois(atraso, () => { tocar("muralha"); this.tremer(); });
  }
}

/* ------------------------------------------------------------ barra de ação */

/** Uma por tela de partida (o mesmo elemento serve para local e online). */
export class BarraBomba {
  static da(tela) {
    if (!tela._barraBomba) tela._barraBomba = new BarraBomba(tela);
    return tela._barraBomba;
  }

  constructor(tela) {
    const el = document.createElement("div");
    el.className = "barra-bombing";
    el.hidden = true;
    el.innerHTML = `
      <button type="button" class="bb-bomba" aria-pressed="false">${iconeItem("bomba")}<span class="bb-texto">Soltar bomba</span></button>
      <div class="bb-poderes" aria-label="Seus poderes"></div>`;
    tela.querySelector(".moldura-tabuleiro").after(el);
    this.el = el;
    this.botao = el.querySelector(".bb-bomba");
    this.poderes = el.querySelector(".bb-poderes");
    this.ligada = false;
    this.aoMudar = null;
    this.botao.addEventListener("click", () => {
      if (this.botao.disabled) return;
      this.definir(!this.ligada);
      tocar(this.ligada ? "plantar" : "pop");
      this.aoMudar?.(this.ligada);
    });
  }

  configurar({ aoMudar }) { this.aoMudar = aoMudar; }
  mostrar(sim) { this.el.hidden = !sim; if (!sim) this.definir(false); }

  definir(sim) {
    this.ligada = sim;
    this.botao.setAttribute("aria-pressed", String(sim));
    this.botao.classList.toggle("ligada", sim);
    this.botao.querySelector(".bb-texto").textContent = sim ? "Bomba armada! Escolha a casa" : "Soltar bomba";
  }

  /**
   * @param {object} extras    extras do Bombing
   * @param {string|null} cor  de quem são os poderes mostrados
   * @param {boolean} minhaVez pode soltar bomba agora?
   * @param {string|null} casaRei onde está o Rei de `cor`
   */
  atualizar(extras, cor, minhaVez, casaRei) {
    if (!extras?.bombing || !cor) { this.poderes.innerHTML = ""; this.botao.disabled = true; this.definir(false); return; }
    const p = extras.poderes[cor];
    const livre = !extras.bombas.some((b) => b.casa === casaRei);
    const pode = minhaVez && p.ativas < p.bombas && livre;
    this.botao.disabled = !pode;
    if (!pode && this.ligada) this.definir(false);
    this.poderes.innerHTML = `
      <span class="bb-poder" title="Alcance do fogo">${iconeItem("fogo")} ${p.fogo}</span>
      <span class="bb-poder" title="Bombas ao mesmo tempo">${iconeItem("bomba")} ${p.bombas - p.ativas}/${p.bombas}</span>
      <span class="bb-poder ${p.chute ? "tem" : "falta"}" role="img" aria-label="Chute ${p.chute ? "disponível" : "indisponível"}" title="Chute: ande para cima de uma bomba para empurrá-la">${iconeItem("chute")}</span>
      <span class="bb-poder ${p.luva ? "tem" : "falta"}" role="img" aria-label="Luva ${p.luva ? "disponível" : "indisponível"}" title="Luva: arremesse uma bomba 3 casas">${iconeItem("luva")}</span>
      ${extras.morte.em !== null && extras.morte.em <= 12 ? `<span class="bb-morte" title="Morte súbita">⬛ ${extras.morte.em === 0 ? "agora" : `em ${extras.morte.em}`}</span>` : ""}`;
  }
}

/** Filtra as jogadas do Rei pelo botão de bomba (arremessos valem sempre). */
export function filtrarBomba(lista, ligada) {
  return lista.filter((l) => l.tipo === "arremesso" || Boolean(l.bomba) === ligada);
}

export function abrirRegrasBombing() {
  abrirModal({
    titulo: "💣 Bombing",
    classe: "modal-regras",
    conteudo: `<div class="regras-rpg">
      <ul>
        <li>Só os dois <b>Reis</b>, num tabuleiro 9×9 que muda a cada partida (sempre igual para os dois lados).</li>
        <li>Na sua vez, o Rei anda <b>1 casa</b> em qualquer direção, ou fica parado (toque nele de novo).</li>
        <li>Ligue <b>💣 Soltar bomba</b> antes de andar: a bomba fica na casa de onde você saiu.</li>
        <li>A bomba explode depois de <b>3 lances</b> (o número em cima dela) em <b>cruz</b>. O fogo para nos pilares ⬛, quebra a primeira caixa 📦 e detona outras bombas.</li>
        <li>As casas em <b style="color:#ff8a5c">laranja</b> vão pegar fogo. Em <b style="color:#ff4d4d">vermelho</b>, explodem no fim do próximo lance.</li>
        <li><b>Rei no fogo perde.</b> Se os dois Reis estiverem no fogo, é empate.</li>
        <li>A partir do lance 60 começa a <b>morte súbita</b>: a cada 6 lances a borda vira muralha. Um Rei pego por ela é esmagado.</li>
      </ul>
      <p class="rotulo">Power-ups (escondidos nas caixas)</p>
      <ul class="bombing-itens">
        <li>${iconeItem("fogo")}<div><b>Fogo +1</b><small>A explosão vai 1 casa mais longe (até 6).</small></div></li>
        <li>${iconeItem("bomba")}<div><b>Bomba +1</b><small>Mais uma bomba ao mesmo tempo (até 4).</small></div></li>
        <li>${iconeItem("chute")}<div><b>Chute</b><small>Ande em linha reta para cima de uma bomba: ela desliza até bater em algo.</small></div></li>
        <li>${iconeItem("luva")}<div><b>Luva</b><small>Arremesse uma bomba (a sua casa ou colada em você) 3 casas para a frente, por cima de tudo. Vale com a bomba do inimigo!</small></div></li>
      </ul>
    </div>`,
    botoes: [{ texto: "Bora explodir!", valor: true, classe: "primario" }],
  });
}
