/**
 * menuPausa.js — Menu de pausa do celular.
 *
 * No celular a tela da partida mostra só o essencial (jogadores, tabuleiro e
 * status). O botão ⏸ abre um menu em tela cheia com a sala, os lances e as
 * ações. No computador nada disso aparece: a lateral fica visível como sempre.
 *
 * Quem decide o que "pausar" significa é o controlador da partida:
 *   • local/bot → o relógio para de verdade e o tabuleiro trava;
 *   • online    → só um menu: a partida é de duas pessoas, o relógio não para.
 * Por isso o menu só avisa (aoAbrir/aoFechar) e o controlador faz o resto.
 *
 * Há um único menu por tela; cada controlador novo chama configurar() e
 * substitui os ganchos do anterior.
 */
import { tocar } from "./som.js";

const CELULAR = "(max-width: 900px)";

export class MenuPausa {
  /** Devolve o menu da tela (criando na primeira vez). */
  static da(tela) {
    if (!tela._menuPausa) tela._menuPausa = new MenuPausa(tela);
    return tela._menuPausa;
  }

  constructor(tela) {
    this.tela = tela;
    this.aberto = false;
    this.ganchos = {};
    this.botao = tela.querySelector("#btn-pausa");
    this.menu = tela.querySelector("#menu-pausa");

    this.botao.addEventListener("click", () => this.abrir());
    tela.querySelector("#btn-continuar").addEventListener("click", () => this.fechar());
    // Tocar no fundo (fora dos painéis) também continua o jogo.
    this.menu.addEventListener("click", (e) => { if (e.target === this.menu) this.fechar(); });
    // Qualquer ação (desistir, empate, girar...) fecha o menu antes de agir:
    // o modal de confirmação ou o próprio tabuleiro precisam ficar à vista.
    tela.querySelector(".acoes").addEventListener("click", (e) => {
      if (e.target.closest("button")) this.fechar();
    }, true);
    document.addEventListener("keydown", (e) => {
      // Esc fecha o menu, mas não quando há um modal por cima (o Esc é dele).
      if (e.key === "Escape" && this.aberto && !document.querySelector(".modal-fundo")) this.fechar();
    });
    // Girou o aparelho / aumentou a janela até o layout de computador: o menu some,
    // então não pode ficar "pausado" escondido.
    this.mq = window.matchMedia(CELULAR);
    this.mq.addEventListener?.("change", () => { if (!this.mq.matches) this.fechar(); });
  }

  /**
   * @param {object} o
   * @param {string} o.titulo
   * @param {string} [o.sub]          frase sob o título
   * @param {boolean} [o.alerta]      destaca a frase (ex. "o relógio não para")
   * @param {()=>void} [o.aoAbrir]
   * @param {()=>void} [o.aoFechar]
   */
  configurar({ titulo, sub = "", alerta = false, aoAbrir, aoFechar }) {
    this.fechar({ silencioso: true });
    this.ganchos = { aoAbrir, aoFechar };
    this.tela.querySelector("#pausa-titulo").textContent = titulo;
    this.definirSub(sub, alerta);
  }

  definirSub(sub, alerta = false) {
    const p = this.tela.querySelector("#pausa-sub");
    p.textContent = sub;
    p.classList.toggle("alerta", alerta);
  }

  abrir() {
    if (this.aberto || !this.mq.matches) return;
    this.aberto = true;
    this.tela.classList.add("pausa-aberta");
    this.botao.setAttribute("aria-expanded", "true");
    this.menu.scrollTop = 0;
    tocar("pop");
    this.ganchos.aoAbrir?.();
    // Mantém o último lance visível dentro do histórico.
    const h = this.menu.querySelector("#historico");
    if (h) h.scrollTop = h.scrollHeight;
  }

  /** @param {{silencioso?: boolean}} [o] silencioso = sem som e sem avisar o controlador */
  fechar({ silencioso = false } = {}) {
    if (!this.aberto) return;
    this.aberto = false;
    this.tela.classList.remove("pausa-aberta");
    this.botao.setAttribute("aria-expanded", "false");
    if (!silencioso) {
      tocar("pop");
      this.ganchos.aoFechar?.();
    }
  }
}
