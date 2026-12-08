/**
 * chatMesa.js — Chat da mesa online e torcida, no estilo dos jogos de celular:
 *
 *  • 💬 abre o painel: 5 frases prontas, emojis e um campo de texto livre,
 *    com o histórico da mesa. Fechado, o botão mostra quantas mensagens novas.
 *  • Quem está sentado "fala" num balão em cima do próprio cartão; quem
 *    assiste aparece numa faixa no canto (e tudo vai para o histórico).
 *  • 📣 só para quem NÃO está jogando (fila e espectadores), com partida
 *    rolando: torce pelas brancas ou pelas pretas → confete de folhas na cor,
 *    para todos da sala. Depois, 30 s até poder torcer de novo.
 *
 * Nada disso aparece no combate (batalha/tiroteio): o CSS esconde com
 * body.em-batalha / body.em-tiroteio e as folhas não nascem.
 */
import { CONFIG } from "../config.js";
import { FRASES_CHAT, EMOJIS_CHAT } from "../sala/botsMesa.js";
import { corDe } from "../sala/estadoSala.js";
import { chuvaDeFolhas, pararFolhas, emCombate } from "./folhas.js";
import { toast } from "./toast.js";
import { tocar } from "./som.js";

const SO_EMOJI = /^(\p{Extended_Pictographic}|\p{Emoji_Presentation})(️|‍|\p{Extended_Pictographic}|\p{Emoji_Modifier})*$/u;
const NOME_COR = { brancas: "Brancas", pretas: "Pretas" };
const MAX_HISTORICO = 50;

export class ChatMesa {
  /**
   * @param {object} o
   * @param {import("../sala/clienteSala.js").ClienteSala} o.cliente
   * @param {import("./painelPartida.js").PainelPartida} o.painel   para achar o cartão de cada cor
   * @param {() => boolean} o.podeTorcer
   */
  constructor({ cliente, painel, podeTorcer }) {
    this.cliente = cliente;
    this.painel = painel;
    this.podeTorcer = podeTorcer;
    this.naoLidas = 0;
    this.proximaTorcida = 0;
    this.montar();
    this.relogio = setInterval(() => this.atualizarTorcida(), 500);
  }

  montar() {
    const r = (this.raiz = document.createElement("div"));
    r.className = "mesa-social";
    r.innerHTML = `
      <div class="ms-feed" aria-live="polite"></div>
      <div class="ms-painel" hidden>
        <div class="ms-cabeca"><strong>💬 Chat da mesa</strong><button class="ms-fechar" aria-label="Fechar">✕</button></div>
        <ol class="ms-historico"><li class="ms-vazio">Ninguém falou nada ainda. Diga oi! 👋</li></ol>
        <div class="ms-frases">${FRASES_CHAT.map((f) => `<button class="ms-frase" data-texto="${f}">${f}</button>`).join("")}</div>
        <div class="ms-emojis">${EMOJIS_CHAT.map((e) => `<button class="ms-emoji" data-texto="${e}">${e}</button>`).join("")}</div>
        <form class="ms-form" autocomplete="off">
          <input class="ms-texto" maxlength="${CONFIG.CHAT_MAX}" placeholder="Escreva uma mensagem…" enterkeyhint="send" />
          <button class="botao primario mini" type="submit">Enviar</button>
        </form>
      </div>
      <div class="ms-torcida" hidden>
        <p>📣 Torcer por quem?</p>
        <div class="ms-torcida-botoes">
          <button class="ms-torcer brancas" data-cor="brancas"><i class="bolinha brancas"></i> Brancas</button>
          <button class="ms-torcer pretas" data-cor="pretas"><i class="bolinha pretas"></i> Pretas</button>
        </div>
      </div>
      <div class="ms-botoes">
        <button class="ms-botao ms-botao-torcer" hidden aria-label="Torcer"><span>📣</span><b class="ms-espera" hidden></b></button>
        <button class="ms-botao ms-botao-chat" aria-label="Chat da mesa"><span>💬</span><b class="ms-badge" hidden></b></button>
      </div>`;
    document.body.appendChild(r);
    const $ = (s) => r.querySelector(s);
    this.el = {
      feed: $(".ms-feed"), painel: $(".ms-painel"), historico: $(".ms-historico"), texto: $(".ms-texto"),
      torcida: $(".ms-torcida"), btTorcer: $(".ms-botao-torcer"), espera: $(".ms-espera"),
      btChat: $(".ms-botao-chat"), badge: $(".ms-badge"),
    };
    this.el.btChat.onclick = () => { tocar("pop"); this.el.painel.hidden ? this.abrirPainel() : this.fecharPainel(); };
    $(".ms-fechar").onclick = () => this.fecharPainel();
    r.querySelectorAll("[data-texto]").forEach((b) => { b.onclick = () => this.enviar(b.dataset.texto, true); });
    $(".ms-form").onsubmit = (ev) => {
      ev.preventDefault();
      const t = this.el.texto.value.trim();
      if (!t) return;
      this.el.texto.value = "";
      this.enviar(t, false);
    };
    this.el.btTorcer.onclick = () => {
      tocar("pop");
      if (Date.now() < this.proximaTorcida) { toast(`Calma! Torça de novo em ${this.segundosEspera()} s`, "alerta", 1800, "torcida"); return; }
      this.fecharPainel();
      this.el.torcida.hidden = !this.el.torcida.hidden;
    };
    r.querySelectorAll(".ms-torcer").forEach((b) => { b.onclick = () => this.torcer(b.dataset.cor); });
    // tocar fora fecha os painéis
    this.foraDali = (ev) => { if (!r.contains(ev.target)) { this.fecharPainel(); this.el.torcida.hidden = true; } };
    document.addEventListener("pointerdown", this.foraDali);
  }

  abrirPainel() {
    this.el.torcida.hidden = true;
    this.el.painel.hidden = false;
    this.naoLidas = 0;
    this.atualizarBadge();
    this.el.historico.scrollTop = this.el.historico.scrollHeight;
  }

  fecharPainel() { if (this.el) this.el.painel.hidden = true; }

  enviar(texto, fechar) {
    tocar("pop");
    this.cliente.chat(texto);
    if (fechar) this.fecharPainel(); // frase pronta/emoji: manda e fecha, como nos jogos
  }

  /* ------------------------------------------------------------ chegando da rede */

  receber(m) {
    const texto = String(m?.texto ?? "").slice(0, CONFIG.CHAT_MAX);
    if (!texto || !this.el) return;
    const e = this.cliente.estado;
    const cor = corDe(e, m.de);
    const eu = m.de === this.cliente.meuId;
    this.adicionarHistorico(m.nome, texto, cor, eu);
    if (this.el.painel.hidden && !eu) { this.naoLidas++; this.atualizarBadge(); }
    if (emCombate()) return; // no combate só guarda; o balão não aparece
    if (cor) this.balao(cor, texto);
    else this.noFeed(`${m.nome}`, texto);
    if (!eu) tocar("pop");
  }

  /** Alguém torceu: aviso + confete de folhas na cor (só fora do combate). */
  torcida(m) {
    if (!this.el) return;
    const eu = m.de === this.cliente.meuId;
    if (eu) this.proximaTorcida = Date.now() + CONFIG.TORCIDA_INTERVALO_MS;
    this.adicionarHistorico(null, `📣 ${m.nome} está torcendo pelas ${NOME_COR[m.cor]}!`, null, false);
    this.atualizarTorcida();
    if (emCombate()) return;
    toast(`📣 ${eu ? "Você está" : `${m.nome} está`} torcendo pelas ${NOME_COR[m.cor]}!`, "info", 2600, "torcida");
    chuvaDeFolhas(m.cor);
  }

  adicionarHistorico(nome, texto, cor, eu) {
    const h = this.el.historico;
    h.querySelector(".ms-vazio")?.remove();
    const li = document.createElement("li");
    li.className = `ms-msg${nome ? "" : " ms-sistema"}${eu ? " eu" : ""}`;
    if (nome) {
      const b = document.createElement("b");
      b.textContent = nome; // textContent: nomes e textos vêm da rede
      if (cor) b.insertAdjacentHTML("afterbegin", `<i class="bolinha ${cor}"></i>`);
      li.append(b, " ");
    }
    li.append(document.createTextNode(texto));
    h.appendChild(li);
    while (h.children.length > MAX_HISTORICO) h.firstElementChild.remove();
    const perto = h.scrollHeight - h.scrollTop - h.clientHeight < 80;
    if (perto || eu) h.scrollTop = h.scrollHeight;
  }

  atualizarBadge() {
    this.el.badge.hidden = !this.naoLidas;
    this.el.badge.textContent = this.naoLidas > 9 ? "9+" : String(this.naoLidas);
  }

  /** Balão de fala em cima do cartão de quem está sentado (estilo emote). */
  balao(cor, texto) {
    const cartao = this.painel.cartaoDe(cor);
    if (!cartao) return;
    cartao.querySelector(".balao-fala")?.remove();
    const b = document.createElement("div");
    b.className = `balao-fala${SO_EMOJI.test(texto.trim()) ? " so-emoji" : ""}${cartao === this.painel.cartoes.topo ? " embaixo" : ""}`;
    b.textContent = texto;
    cartao.appendChild(b);
    setTimeout(() => { b.classList.add("saindo"); setTimeout(() => b.remove(), 350); }, 3400);
  }

  /** Mensagem de quem assiste: faixa curta no canto, some sozinha. */
  noFeed(nome, texto) {
    const f = this.el.feed;
    const d = document.createElement("div");
    d.className = `ms-feed-item${SO_EMOJI.test(texto.trim()) ? " so-emoji" : ""}`;
    const b = document.createElement("b");
    b.textContent = nome;
    d.append(b, " ", document.createTextNode(texto));
    f.appendChild(d);
    while (f.children.length > 3) f.firstElementChild.remove();
    setTimeout(() => { d.classList.add("saindo"); setTimeout(() => d.remove(), 400); }, 4500);
  }

  /* ------------------------------------------------------------ torcida */

  segundosEspera() { return Math.max(0, Math.ceil((this.proximaTorcida - Date.now()) / 1000)); }

  torcer(cor) {
    if (!this.podeTorcer()) { this.el.torcida.hidden = true; return; }
    if (Date.now() < this.proximaTorcida) return;
    tocar("pop");
    this.el.torcida.hidden = true;
    // trava já aqui (o host confirma mandando a torcida de volta para todos)
    this.proximaTorcida = Date.now() + CONFIG.TORCIDA_INTERVALO_MS;
    this.cliente.torcer(cor);
    this.atualizarTorcida();
  }

  /** Mostra/esconde o 📣 e a contagem até poder torcer de novo. */
  atualizarTorcida() {
    if (!this.el) return;
    const pode = this.podeTorcer();
    this.el.btTorcer.hidden = !pode;
    if (!pode) this.el.torcida.hidden = true;
    const s = this.segundosEspera();
    this.el.espera.hidden = !s;
    this.el.espera.textContent = `${s}s`;
    this.el.btTorcer.classList.toggle("esperando", s > 0);
  }

  /** Chamado a cada estado novo (sentou, levantou, partida começou/acabou…). */
  atualizar() { this.atualizarTorcida(); }

  destruir() {
    clearInterval(this.relogio);
    document.removeEventListener("pointerdown", this.foraDali);
    this.raiz?.remove();
    this.el = null;
    pararFolhas();
  }
}
