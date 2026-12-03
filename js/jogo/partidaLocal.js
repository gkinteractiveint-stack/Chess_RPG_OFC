/**
 * partidaLocal.js — Controlador das partidas no mesmo aparelho:
 *   • dois jogadores humanos revezando, ou
 *   • humano contra o bot (config.bot = { cor, nivel }).
 *
 * Liga as três peças independentes:
 *   MotorPartida (árbitro) ←→ Tabuleiro (interação) ←→ PainelPartida (informações)
 * Na Etapa 2, um controlador online fará o mesmo papel, mas mandando a jogada
 * para o host em vez de chamar o motor direto.
 *
 * O bot é só "mais um jogador": quando é a vez dele, pedimos a jogada às regras
 * (regras.jogadaBot, que roda num Web Worker) e aplicamos pelo MESMO caminho de
 * uma jogada humana (this.jogar). Nada de atalhos que pulem a validação.
 */
import { MotorPartida, textoResultado, TITULO_RESULTADO } from "./motorPartida.js";
import { pedirJogadaBot } from "./botGenerico.js";
import { Tabuleiro } from "../ui/tabuleiro.js";
import { PainelPartida } from "../ui/painelPartida.js";
import { tocar } from "../ui/som.js";
import { toast } from "../ui/toast.js";
import { abrirModal } from "../ui/modal.js";
import { confete } from "../ui/efeitos.js";
import { CONFIG } from "../config.js";

const NOME_COR = { brancas: "Brancas", pretas: "Pretas" };
const VALOR = { p: 1, n: 3, b: 3, r: 5, q: 9 };
/** Tempo mínimo de "pensamento" do bot: lances instantâneos parecem robóticos demais. */
const PENSAR_MIN_MS = 550;

export class PartidaLocal {
  /**
   * @param {object} o
   * @param {HTMLElement} o.tela        #tela-partida
   * @param {string} o.tempo            "10+0", "livre"...
   * @param {{brancas:string, pretas:string}} o.nomes
   * @param {boolean} [o.girarAuto]     girar o tabuleiro para quem joga (só humano × humano)
   * @param {{cor:string, nivel:string}|null} [o.bot]  cor e nível do bot, ou null
   * @param {()=>void} o.aoSair         voltar ao menu
   */
  constructor({ tela, tempo, nomes, girarAuto = false, bot = null, aoSair, variante = CONFIG.VARIANTE_PADRAO }) {
    this.tela = tela;
    tela.dataset.modo = "local";
    tela.querySelector("#btn-sair-texto").textContent = "Voltar ao início";
    this.config = { tempo, nomes, girarAuto: girarAuto && !bot, bot, variante };
    this.aoSair = aoSair;
    this.painel = new PainelPartida(tela);
    this.tabuleiro = null;
    this.relogioTimer = null;
    this.tokenBot = 0; // muda a cada nova partida/desfazer: respostas antigas do bot são descartadas
    this.ligarBotoes();
    this.novaPartida();
  }

  get bot() { return this.config.bot; }
  get corHumano() { return this.bot ? (this.bot.cor === "brancas" ? "pretas" : "brancas") : null; }
  vezDoBot() { return Boolean(this.bot) && !this.motor.resultado && this.motor.vezDe === this.bot.cor; }

  novaPartida() {
    const { tempo, variante, nomes } = this.config;
    this.tokenBot++;
    this.motor = new MotorPartida({ regrasId: variante, tempo });
    const regras = this.motor.regras;
    this.pecasIniciais = regras.pecas(regras.estadoInicial());
    this.fimMostrado = false;

    if (!this.tabuleiro) {
      this.tabuleiro = new Tabuleiro(this.tela.querySelector("#tabuleiro"), {
        colunas: regras.info.colunas,
        linhas: regras.info.linhas,
        jogadasLegais: (casa) => (this.motor.resultado ? [] : regras.jogadasLegais(this.motor.estado, casa)),
        // Pode mexer quem estiver na vez — menos o bot, que joga sozinho.
        podeSelecionar: (_casa, peca) => !this.motor.resultado && peca.cor === this.motor.vezDe && !this.vezDoBot(),
        aoJogar: (jogada) => (this.vezDoBot() ? false : this.jogar(jogada)),
      });
    }
    // Contra o bot, o humano fica sempre "sentado" do lado dele.
    const lado = this.corHumano || "brancas";
    this.tabuleiro.limparFim();
    this.tabuleiro.bloquear(false);
    this.tabuleiro.definirOrientacao(lado);
    this.painel.definirOrientacao(lado);
    this.painel.definirJogadores(nomes, { bot: this.bot?.cor });
    this.painel.definirPensando(null);
    const desfazer = this.tela.querySelector("#btn-desfazer");
    desfazer.hidden = !this.bot;
    this.tela.querySelector("#btn-girar").hidden = Boolean(this.bot);

    const v = this.motor.visao();
    this.tabuleiro.render(v.pecas, { animar: false });
    this.tabuleiro.animarEntrada();
    this.atualizarTudo();
    tocar("inicio");

    clearInterval(this.relogioTimer);
    this.relogioTimer = setInterval(() => this.tique(), 100);
    // Se o bot for de brancas, ele abre — depois que as peças terminarem de cair.
    this.agendarBot(1300);
  }

  /** Aplica uma jogada (humana ou do bot). Devolve false se for rejeitada. */
  jogar(jogada) {
    const cor = this.motor.vezDe;
    const r = this.motor.jogar(jogada, cor, Date.now());
    if (!r.ok) {
      toast(r.erro, "erro");
      return false;
    }
    const v = this.motor.visao();
    this.tabuleiro.render(v.pecas, { lance: r.lance });

    // Som certo para cada tipo de lance.
    if (v.xeque) tocar("xeque");
    else if (r.lance.captura) tocar("capturar");
    else if (r.lance.san.startsWith("O-")) tocar("roque");
    else tocar("mover");

    this.atualizarTudo();
    if (this.config.girarAuto && !v.resultado) {
      setTimeout(() => this.girarPara(this.motor.vezDe), CONFIG.ANIMACAO_MS + 250);
    }
    this.agendarBot();
    return true;
  }

  /** Se for a vez do bot, pede a jogada e aplica quando chegar. */
  async agendarBot(atrasoExtra = 0) {
    if (!this.vezDoBot()) return;
    const token = ++this.tokenBot;
    const inicio = Date.now();
    this.painel.definirPensando(this.bot.cor);
    this.atualizarStatus();
    let jogada = null;
    try {
      jogada = await pedirJogadaBot(this.motor.regras, this.motor.estado, this.bot.nivel);
    } catch (err) {
      console.error(err);
    }
    const falta = PENSAR_MIN_MS + atrasoExtra - (Date.now() - inicio);
    if (falta > 0) await new Promise((r) => setTimeout(r, falta));
    if (token !== this.tokenBot || !this.vezDoBot()) return; // partida mudou enquanto pensava
    this.painel.definirPensando(null);
    if (!jogada) {
      toast("O bot não conseguiu jogar 😵", "erro");
      return;
    }
    // Mostra qual peça o bot "pegou" antes de mover.
    this.tabuleiro.anunciar(jogada.de);
    await new Promise((r) => setTimeout(r, 220));
    if (token !== this.tokenBot) return;
    this.jogar(jogada);
  }

  /** Reflete a visão do motor em todos os componentes. */
  atualizarTudo() {
    const v = this.motor.visao();
    this.tabuleiro.definirUltimoLance(v.ultimoLance);
    this.tabuleiro.definirXeque(v.xeque);
    this.painel.atualizarHistorico(v.historico);
    this.painel.atualizarCapturas(v.pecas, this.pecasIniciais);
    this.painel.atualizarRelogios(this.motor.relogio);
    this.tela.querySelector("#btn-desfazer").disabled = this.motor.lances.length === 0;
    if (v.resultado) this.mostrarFim(v);
    else this.atualizarStatus();
  }

  atualizarStatus() {
    const v = this.motor.visao();
    if (v.resultado) return;
    if (this.vezDoBot()) this.painel.definirStatus(v.xeque ? "Xeque no bot! 🤖 pensando…" : "🤖 Bot pensando…", v.xeque ? "xeque" : "bot");
    else if (v.xeque) this.painel.definirStatus(this.bot ? "Xeque! Defenda seu rei!" : `Xeque! ${NOME_COR[v.vezDe]} precisam se defender`, "xeque");
    else if (this.bot) this.painel.definirStatus("Sua vez!", v.vezDe);
    else this.painel.definirStatus(`Vez das ${NOME_COR[v.vezDe].toLowerCase()}`, v.vezDe);
  }

  tique() {
    const agora = Date.now();
    this.painel.atualizarRelogios(this.motor.relogio, agora);
    if (!this.motor.resultado && this.motor.verificarTempo(agora)) {
      tocar("erro");
      this.tokenBot++;
      this.painel.definirPensando(null);
      this.atualizarTudo();
    }
  }

  girarPara(cor) {
    this.tabuleiro.definirOrientacao(cor);
    this.painel.definirOrientacao(cor);
    this.painel.atualizarRelogios(this.motor.relogio);
  }

  /** Desfazer (só contra o bot): volta até ser a vez do humano de novo. */
  desfazer() {
    const n = this.motor.lances.length;
    if (!n) return;
    this.tokenBot++; // cancela um bot que esteja pensando
    this.painel.definirPensando(null);
    // Se é a vez do humano, o bot já respondeu: volta 2 lances (o dele e o seu).
    let qtd = this.motor.vezDe === this.corHumano && !this.motor.resultado ? 2 : 1;
    if (this.motor.resultado && this.motor.vezDe === this.corHumano) qtd = 2; // levou mate do bot
    qtd = Math.min(qtd, n);
    this.motor.desfazer(qtd);
    this.fimMostrado = false;
    this.tabuleiro.limparFim();
    this.tabuleiro.bloquear(false);
    this.tabuleiro.render(this.motor.visao().pecas); // as peças deslizam de volta
    tocar("pop");
    this.atualizarTudo();
    this.agendarBot(); // ex.: bot de brancas e voltamos ao início
  }

  async mostrarFim(v) {
    if (this.fimMostrado) return;
    this.fimMostrado = true;
    const res = v.resultado;
    this.tabuleiro.bloquear(true);
    this.painel.definirPensando(null);
    this.painel.definirStatus(textoResultado(res), "fim");

    if (res.tipo === "xequeMate") this.tabuleiro.definirMate(v.xeque);
    await new Promise((r) => setTimeout(r, res.tipo === "xequeMate" ? 1300 : 500));
    if (!this.motor.resultado) return; // desfizeram antes do modal abrir

    // Contra o bot, "vitória" com festa só se quem venceu foi o humano.
    const humanoVenceu = this.bot ? res.vencedor === this.corHumano : Boolean(res.vencedor);
    const botVenceu = this.bot && res.vencedor === this.bot.cor;
    if (humanoVenceu) { tocar("vitoria"); confete(); } else if (botVenceu) tocar("erro"); else tocar("empate");

    const nome = res.vencedor ? this.config.nomes[res.vencedor] : null;
    const icone = botVenceu ? "🤖" : res.vencedor ? "🏆" : "🤝";
    const frase = botVenceu ? `<strong class="fim-nome"></strong> venceu desta vez!`
      : res.vencedor ? `<strong class="fim-nome"></strong> venceu!` : "Ninguém perdeu hoje.";
    const botoes = [
      { texto: "Ver tabuleiro", valor: "ver", classe: "secundario" },
      { texto: "Jogar de novo", valor: "nova", classe: "primario" },
    ];
    if (this.bot) botoes.splice(1, 0, { texto: "↶ Desfazer", valor: "desfazer", classe: "secundario" });
    const escolha = await abrirModal({
      titulo: TITULO_RESULTADO[res.tipo] || "Fim de jogo",
      conteudo: `
        <div class="fim-icone ${botVenceu ? "robo" : res.vencedor ? "trofeu" : "aperto"}">${icone}</div>
        <p class="fim-texto">${frase}</p>
        <p class="fim-motivo"></p>`,
      classe: "modal-fim",
      botoes,
      aoAbrir: (raiz) => {
        const n = raiz.querySelector(".fim-nome");
        if (n) n.textContent = nome;
        raiz.querySelector(".fim-motivo").textContent = textoResultado(res);
      },
    });
    if (escolha === "nova") this.novaPartida();
    else if (escolha === "desfazer") this.desfazer();
  }

  /** O bot aceita empate se estiver perdendo material ou se a partida estiver longa e equilibrada. */
  botAceitaEmpate() {
    let saldo = 0;
    for (const p of Object.values(this.motor.regras.pecas(this.motor.estado))) {
      saldo += (VALOR[p.tipo] || 0) * (p.cor === this.bot.cor ? 1 : -1);
    }
    return saldo <= -2 || (saldo <= 0 && this.motor.lances.length >= 60);
  }

  ligarBotoes() {
    const on = (id, fn) => { this.tela.querySelector(id).onclick = fn; };
    on("#btn-desistir", async () => {
      if (this.motor.resultado) return;
      // Contra o bot quem desiste é sempre o humano; em dupla, quem está na vez.
      const cor = this.corHumano || this.motor.vezDe;
      const ok = await abrirModal({
        titulo: "Desistir?",
        conteudo: `<p>As <strong>${NOME_COR[cor].toLowerCase()}</strong> (${esc(this.config.nomes[cor])}) vão entregar a partida.</p>`,
        botoes: [{ texto: "Continuar jogando", valor: false, classe: "secundario" }, { texto: "Desistir", valor: true, classe: "perigo" }],
      });
      if (ok && !this.motor.resultado) { this.tokenBot++; this.motor.desistir(cor); this.atualizarTudo(); }
    });
    on("#btn-empate", async () => {
      if (this.motor.resultado) return;
      if (this.bot) {
        tocar("pop");
        toast("Você propôs empate ao bot…", "info", 1500);
        await new Promise((r) => setTimeout(r, 900));
        if (this.motor.resultado) return;
        if (this.botAceitaEmpate()) {
          toast("🤖 O bot aceitou o empate", "sucesso");
          this.tokenBot++;
          this.motor.empatarPorAcordo();
          this.atualizarTudo();
        } else {
          toast("🤖 O bot recusou: ele acha que ainda dá para ganhar!", "alerta");
        }
        return;
      }
      const quem = this.motor.vezDe;
      const outro = quem === "brancas" ? "pretas" : "brancas";
      toast(`${NOME_COR[quem]} propõem empate`, "info");
      const ok = await abrirModal({
        titulo: "Proposta de empate",
        conteudo: `<p><strong>${esc(this.config.nomes[outro])}</strong>, as ${NOME_COR[quem].toLowerCase()} propõem empate. Aceita?</p>`,
        botoes: [{ texto: "Recusar", valor: false, classe: "secundario" }, { texto: "Aceitar empate", valor: true, classe: "primario" }],
      });
      if (ok && !this.motor.resultado) { this.motor.empatarPorAcordo(); this.atualizarTudo(); }
      else if (ok === false) toast("Empate recusado", "alerta");
    });
    on("#btn-girar", () => {
      this.girarPara(this.tabuleiro.orientacao === "brancas" ? "pretas" : "brancas");
    });
    on("#btn-desfazer", () => this.desfazer());
    on("#btn-nova", async () => {
      if (!this.motor.resultado && this.motor.lances.length) {
        const ok = await abrirModal({
          titulo: "Nova partida?",
          conteudo: "<p>A partida atual será perdida.</p>",
          botoes: [{ texto: "Cancelar", valor: false, classe: "secundario" }, { texto: "Recomeçar", valor: true, classe: "primario" }],
        });
        if (!ok) return;
      }
      this.novaPartida();
    });
    on("#btn-sair", () => this.encerrar());
  }

  /** Para timers e cancela o bot (ao trocar de tela ou começar outra partida). */
  parar() {
    clearInterval(this.relogioTimer);
    this.tokenBot++;
  }

  /** Botão "Voltar ao início". */
  encerrar() {
    this.parar();
    this.aoSair?.();
  }
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
