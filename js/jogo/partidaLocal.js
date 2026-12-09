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
 *
 * Xadrez RPG: uma captura pode virar "pendência" (o dono da peça atacada
 * decide se confronta) e depois uma batalha por turnos. O controlador só
 * pergunta/mostra e repassa as respostas ao motor (motor.responder); a
 * batalha é desenhada pela TelaBatalha. O tabuleiro só anda depois que a
 * tela da batalha fecha.
 *
 * Chess TPS: igual, mas a pendência depois do confronto é um "duelo": abre o
 * tiroteio 3D (Tiroteio), que devolve a vida que sobrou para cada peça.
 */
import { MotorPartida, textoResultado, TITULO_RESULTADO } from "./motorPartida.js";
import { pedirJogadaBot } from "./botGenerico.js";
import { Tabuleiro } from "../ui/tabuleiro.js";
import { PainelPartida } from "../ui/painelPartida.js";
import { tocar } from "../ui/som.js";
import { toast } from "../ui/toast.js";
import { abrirModal } from "../ui/modal.js";
import { confete } from "../ui/efeitos.js";
import { MenuPausa } from "../ui/menuPausa.js";
import { TelaBatalha } from "../ui/telaBatalha.js";
import { perguntarConfronto, abrirRegras, abrirRegrasTPS } from "../ui/rpgUI.js";
import { revelarCarta, atualizarHudCaos, abrirRegrasAleatorio, fecharCartas } from "../ui/cartasCaos.js";
import { historicoNevoa, mostrarCortina, abrirRegrasNevoa } from "../ui/nevoaUI.js";
import { abrirRegrasGigante } from "../ui/giganteUI.js";
import { BarraBomba, filtrarBomba, abrirRegrasBombing } from "../ui/bombingUI.js";
import { MaoClashing, animarRodada, abrirRegrasClashing } from "../ui/clashingUI.js";
import { Tiroteio } from "../ui/tiroteio.js";
import { precarregarMusica, tocarMusicaTabuleiro, pararMusicaTabuleiro } from "../ui/musica.js";
import { CONFIG } from "../config.js";
import { registrarPartida, contarBatalhas, avatarHtml } from "../perfil/perfil.js";
import { htmlRecompensa, animarRecompensa } from "../ui/telaPerfil.js";

const NOME_COR = { brancas: "Brancas", pretas: "Pretas" };
const VALOR = { p: 1, n: 3, b: 3, d: 4, r: 5, a: 7, c: 8, q: 9 };
/** Tempo mínimo de "pensamento" do bot: lances instantâneos parecem robóticos demais. */
const PENSAR_MIN_MS = 550;
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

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
    this.pausado = false;
    // Celular: o menu de pausa aqui é uma pausa DE VERDADE (relógio e bot param).
    this.menu = MenuPausa.da(tela);
    this.menu.configurar({ titulo: "Pausa", aoAbrir: () => this.pausar(), aoFechar: () => this.retomar() });
    this.batalha = new TelaBatalha({
      aoComando: (acao) => this.responder(acao),
      aoFechar: (id) => this.aposBatalha(id),
    });
    // Bombing: botão "Soltar bomba" — ao ligar/desligar, o Rei já mostra as casas de novo.
    this.barra = BarraBomba.da(tela);
    this.barra.configurar({ aoMudar: () => this.selecionarRei() });
    // Clashing: a mão de cartas; "Pronto" manda o plano pelo mesmo caminho de um lance.
    this.mao = MaoClashing.da(tela);
    this.mao.configurar({ aoEnviar: (j) => (this.vezDoBot() || this.animandoClash ? false : this.jogar(j)) });
    this.tokenClash = 0;
    this.animandoClash = false;
    this.ligarBotoes();
    this.novaPartida();
  }

  get bot() { return this.config.bot; }
  get corHumano() { return this.bot ? (this.bot.cor === "brancas" ? "pretas" : "brancas") : null; }
  vezDoBot() { return Boolean(this.bot) && !this.motor.resultado && !this.motor.pendencia && this.motor.vezDe === this.bot.cor; }

  novaPartida() {
    const { tempo, variante, nomes } = this.config;
    this.tokenBot++;
    this.janelaConfronto?.abort();
    if (this.batalha.aberta) this.batalha.destruir();
    this.tiroteio?.destruir();
    this.tiroteio = null;
    this.motor = new MotorPartida({ regrasId: variante, tempo });
    this.pararCarta();
    this.pararCortina();
    this.olhando = "brancas"; // Névoa local: de quem é a vista agora
    const regras = this.motor.regras;
    if (regras.batalha || regras.duelo) precarregarMusica(Boolean(regras.duelo));
    tocarMusicaTabuleiro();
    this.pecasIniciais = regras.pecas(regras.estadoInicial());
    this.fimMostrado = false;
    this.recompensa = undefined; // moedas desta partida (pagas uma vez só, mesmo se desfizer)
    this.recompensaMostrada = false;

    if (!this.tabuleiro) {
      this.tabuleiro = new Tabuleiro(this.tela.querySelector("#tabuleiro"), {
        colunas: regras.info.colunas,
        linhas: regras.info.linhas,
        jogadasLegais: (casa) => {
          if (this.motor.resultado) return [];
          const l = this.motor.regras.jogadasLegais(this.motor.estado, casa);
          return this.motor.regras.bombing ? filtrarBomba(l, this.barra.ligada) : l;
        },
        // Pode mexer quem estiver na vez — menos o bot, que joga sozinho.
        podeSelecionar: (_casa, peca) => !this.motor.resultado && !this.motor.pendencia && peca.cor === this.motor.vezDe && !this.vezDoBot(),
        aoJogar: (jogada) => (this.vezDoBot() ? false : this.jogar(jogada)),
        aoClicarCasa: (casa) => this.mao.clicarCasa(casa),
      });
    }
    // Contra o bot, o humano fica sempre "sentado" do lado dele.
    const lado = this.corHumano || "brancas";
    this.tabuleiro.limparFim();
    this.tabuleiro.marcarConfronto(null);
    this.tabuleiro.bloquear(false);
    this.tabuleiro.definirOrientacao(lado);
    this.painel.definirOrientacao(lado);
    // Contra o bot, o cartão do jogador mostra o avatar do perfil.
    this.painel.definirJogadores(nomes, { bot: this.bot?.cor, avatares: this.bot ? { [this.corHumano]: avatarHtml() } : {} });
    this.painel.definirPensando(null);
    const desfazer = this.tela.querySelector("#btn-desfazer");
    desfazer.hidden = !this.bot;
    this.tela.querySelector("#btn-girar").hidden = Boolean(this.bot);
    this.tela.querySelector("#btn-regras").hidden = !regras.batalha && !regras.duelo && !regras.cartas && !regras.nevoa && !regras.gigante && !regras.bombing && !regras.clashing;
    this.barra.mostrar(Boolean(regras.bombing));
    this.pararClash();
    this.tabuleiro.clash.limpar();
    this.mao.mostrar(Boolean(regras.clashing), this.tabuleiro);
    this.tabuleiro.cenario.atualizar(null); // tabuleiro novo (sorteado de novo): nada de animar a troca

    this.aplicarNevoa();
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
    this.avisarContra(r.lance, cor);
    this.barra.definir(false);
    if (r.pendente) {
      // Investida sobre quem tem contra-ataque: a peça ainda NÃO anda — primeiro
      // o dono da peça atacada decide se confronta.
      this.tabuleiro.voltar(this.tabuleiro.els[jogada.de]);
      this.tabuleiro.marcarConfronto(this.motor.pendencia);
      tocar("investida");
      this.atualizarTudo();
      this.tratarPendencia();
      return true;
    }
    this.mostrarLance(r.lance);
    return true;
  }

  /** Desenha um lance concluído (normal, captura aceita ou fim de batalha). */
  mostrarLance(lance) {
    if (lance.clashing) { this.mostrarClash(lance); return; }
    const v = this.motor.visao();
    // Se a defesa venceu a batalha (ou a Contra-Captura matou o atacante), ninguém desliza.
    const animado = (lance.batalha && !lance.batalha.capturou) || lance.semDeslize ? null : lance;
    // Super Aleatório: saiu carta neste lance → primeiro o lance, depois a carta, depois o efeito.
    const carta = v.extras?.carta;
    const novaCarta = Boolean(carta && carta.n !== this.cartaVista);
    if (novaCarta) this.cartaVista = carta.n;
    this.tabuleiro.render(novaCarta && v.extras.pecasAntes ? v.extras.pecasAntes : v.pecas, { lance: animado });

    // Som certo para cada tipo de lance.
    if (v.xeque) tocar("xeque");
    else if (lance.batalha) tocar("pop");
    else if (lance.captura) tocar("capturar");
    else if (lance.san.startsWith("O-")) tocar("roque");
    else tocar("mover");

    if (novaCarta) { this.mostrarCarta(carta); return; }
    this.depoisDoLance();
  }

  depoisDoLance() {
    // Névoa e Clashing a dois no mesmo aparelho: quem joga a seguir não pode ver o que o outro fez.
    const passar = (this.motor.regras.nevoa || this.motor.regras.clashing) && !this.bot && !this.motor.resultado;
    if (passar && this.motor.regras.clashing) this.mao.ocultar(true);
    this.atualizarTudo();
    if (passar) { this.passarAparelho(); return; }
    if (this.config.girarAuto && !this.motor.resultado) {
      setTimeout(() => this.girarPara(this.motor.vezDe), CONFIG.ANIMACAO_MS + 250);
    }
    this.agendarBot();
  }

  /* ---------------------------------------------------------- Clashing */

  /** Plano confirmado. Se fechou a rodada, as peças lutam na tela antes de seguir. */
  async mostrarClash(lance) {
    if (!lance.rodada) { tocar("carta"); this.depoisDoLance(); return; }
    const token = ++this.tokenClash;
    this.animandoClash = true;
    this.tabuleiro.bloquear(true);
    this.atualizarTudo();
    const v = this.motor.visao();
    try {
      await animarRodada(this.tabuleiro, v.extras.anterior, () => token !== this.tokenClash);
    } catch (err) { console.error(err); }
    if (token !== this.tokenClash) return;
    this.animandoClash = false;
    if (!this.pausado) this.tabuleiro.bloquear(false);
    this.tabuleiro.render(this.motor.visao().pecas);
    this.depoisDoLance();
  }

  pararClash() {
    this.tokenClash = (this.tokenClash || 0) + 1;
    this.animandoClash = false;
  }

  atualizarClashing(v) {
    if (!this.motor.regras.clashing) return;
    if (!this.animandoClash) {
      this.tabuleiro.clash.muralhas(v.extras.muralhas);
      this.tabuleiro.clash.ordem(v.resultado ? null : v.extras.ordem); // quem age primeiro na próxima batalha
    }
    const cor = this.corHumano || v.vezDe;
    const pode = !v.resultado && v.vezDe === cor && !this.vezDoBot() && !this.pausado && !this.animandoClash;
    const aviso = this.animandoClash ? "⚔ As peças estão lutando…" : v.resultado ? "Partida encerrada" : this.vezDoBot() ? "O rival está escolhendo as cartas…" : this.pausado ? "Pausado" : "";
    this.mao.atualizar(v.extras, cor, pode, v.pecas, aviso);
  }

  /** Super Aleatório: vira a carta na tela e só então aplica o efeito no tabuleiro. */
  async mostrarCarta(carta) {
    const token = ++this.tokenCarta;
    this.revelando = true;
    this.tabuleiro.bloquear(true);
    await espera(CONFIG.ANIMACAO_MS + 150);
    if (token !== this.tokenCarta) return;
    await revelarCarta(carta);
    if (token !== this.tokenCarta) return;
    this.revelando = false;
    this.tabuleiro.bloquear(false);
    const v = this.motor.visao();
    this.tabuleiro.render(v.pecas); // efeito da carta instantânea: peças escorregam, somem, surgem
    this.depoisDoLance();
  }

  /* ---------------------------------------------------------- Névoa */

  /** De que lado a névoa é vista agora (null = sem névoa, tudo à mostra). */
  ladoNevoa() {
    if (!this.motor.regras.nevoa || this.motor.resultado) return null;
    return this.bot ? this.corHumano : this.olhando;
  }

  aplicarNevoa() {
    this.tabuleiro.definirNevoa(this.ladoNevoa(), this.motor.regras.visao);
  }

  /** Névoa entre duas pessoas no mesmo aparelho: cobre o tabuleiro até o próximo jogador estar pronto. */
  async passarAparelho() {
    const token = ++this.tokenCortina;
    this.tabuleiro.bloquear(true);
    await espera(CONFIG.ANIMACAO_MS + 300);
    if (token !== this.tokenCortina) return;
    const cor = this.motor.vezDe;
    this.olhando = "ninguem";
    this.aplicarNevoa();
    this.painel.atualizarHistorico(historicoNevoa(this.motor.visao().historico, this.olhando));
    this.cortina = mostrarCortina(this.tabuleiro.el, cor, this.motor.regras.clashing ? "🃏" : undefined);
    tocar("pop");
    await this.cortina.promessa;
    if (token !== this.tokenCortina) return;
    this.cortina = null;
    this.mao.ocultar(false);
    this.olhando = cor;
    this.girarPara(cor);
    this.aplicarNevoa();
    if (!this.pausado) this.tabuleiro.bloquear(false);
    this.atualizarTudo();
  }

  pararCortina() {
    this.tokenCortina = (this.tokenCortina || 0) + 1;
    this.cortina?.fechar();
    this.cortina = null;
    this.mao?.ocultar(false);
  }

  /** Cancela uma carta na tela (desfazer, nova partida, sair). */
  pararCarta() {
    this.tokenCarta = (this.tokenCarta || 0) + 1;
    this.revelando = false;
    this.cartaVista = this.motor?.visao().extras?.carta?.n || 0;
    fecharCartas();
  }

  avisarContra(lance, cor) {
    if (!lance?.ganhouContra) return;
    const quem = this.bot ? (cor === this.bot.cor ? "O bot ganhou" : "Você ganhou") : `${NOME_COR[cor]} ganharam`;
    toast(`⚔ ${quem} +1 contra-ataque!`, "sucesso");
  }

  /* ------------------------------------------------ Xadrez RPG: confronto e batalha */

  /** Há algo esperando resposta? Pergunta a quem deve (ou deixa o bot decidir). */
  async tratarPendencia() {
    const p = this.motor.pendencia;
    if (!p || this.pausado) return;
    if (p.tipo === "batalha") { this.sincronizarBatalha(); return; }
    if (p.tipo === "duelo") { this.abrirTiroteio(p); return; }
    // Decisão de confronto
    this.atualizarStatus();
    if (this.bot && p.cor === this.bot.cor) {
      const token = ++this.tokenBot;
      this.painel.definirPensando(this.bot.cor);
      await espera(1100);
      if (token !== this.tokenBot) return;
      this.painel.definirPensando(null);
      const resp = this.motor.regras.respostaBot(this.motor.estado, p.cor);
      const tiro = Boolean(this.motor.regras.duelo);
      toast(resp.confrontar ? (tiro ? "🤖 O bot gastou um contra-ataque: TIROTEIO!" : "🤖 O bot gastou um contra-ataque: CONFRONTO!") : "🤖 O bot deixou capturar", resp.confrontar ? "alerta" : "info");
      this.responder(resp);
      return;
    }
    if (this.janelaConfronto && !this.janelaConfronto.signal.aborted) return; // já está perguntando
    this.janelaConfronto = new AbortController();
    const contra = this.motor.visao().extras?.contra?.[p.cor] ?? 0;
    const sim = await perguntarConfronto(p, {
      nome: this.bot ? null : this.config.nomes[p.cor],
      contra,
      cancelar: this.janelaConfronto.signal,
      tiroteio: Boolean(this.motor.regras.duelo),
    });
    if (this.janelaConfronto.signal.aborted) return;
    this.janelaConfronto = null;
    this.responder({ confrontar: sim });
  }

  /** Repassa uma resposta (confronto ou ação de batalha) ao motor. */
  responder(resposta) {
    const p = this.motor.pendencia;
    if (!p) return;
    const r = this.motor.responder(resposta, p.cor);
    if (!r.ok) { toast(r.erro, "erro"); this.tratarPendencia(); return; }
    if (p.tipo === "confronto") {
      this.tabuleiro.marcarConfronto(null);
      if (r.lance) { this.mostrarLance(r.lance); return; } // deixou capturar
    }
    if (p.tipo === "duelo") { if (r.lance) this.mostrarLance(r.lance); return; }
    if (this.motor.pendencia?.tipo === "duelo") { this.tratarPendencia(); return; }
    this.sincronizarBatalha();
  }

  /** Chess TPS: abre o tiroteio 3D e, quando acabar, manda a vida que sobrou para as regras. */
  async abrirTiroteio(p) {
    if (this.tiroteio) return; // já aberto (ex.: voltou da pausa)
    this.atualizarStatus();
    const t = new Tiroteio({ duelo: p.d, lado: this.corHumano || p.d.atacante, nivel: this.bot?.nivel });
    this.tiroteio = t;
    pararMusicaTabuleiro(200);
    const r = await t.abrir();
    if (this.tiroteio !== t) return; // partida nova / saiu no meio
    this.tiroteio = null;
    tocarMusicaTabuleiro();
    if (!r || this.motor.pendencia?.tipo !== "duelo") return;
    this.responder(r);
  }

  /** Manda o estado atual da batalha para a tela (e chama o bot, se for a vez dele). */
  sincronizarBatalha() {
    const b = this.motor.regras.batalha?.(this.motor.estado);
    if (!b) return;
    this.atualizarStatus();
    this.batalha.sincronizar(b, {
      lado: this.corHumano || this.tabuleiro.orientacao,
      controla: (cor) => !this.bot || cor === this.corHumano,
      rotuloEspera: () => "🤖 Bot pensando…",
    });
    this.agendarBotBatalha();
  }

  async agendarBotBatalha() {
    const p = this.motor.pendencia;
    if (!this.bot || p?.tipo !== "batalha" || p.cor !== this.bot.cor || this.pausado) return;
    const token = ++this.tokenBot;
    await this.batalha.ocioso();
    await espera(650);
    if (token !== this.tokenBot || this.motor.pendencia?.tipo !== "batalha") return;
    this.responder(this.motor.regras.respostaBot(this.motor.estado, this.bot.cor));
  }

  /** A tela da batalha fechou (fanfarra acabou): agora o tabuleiro mostra o resultado. */
  aposBatalha(id) {
    tocarMusicaTabuleiro(); // de volta ao tabuleiro: a música calma retoma
    const lance = this.motor.ultimoLance;
    if (lance?.batalha?.id === id) this.mostrarLance(lance);
  }

  /** Se for a vez do bot, pede a jogada e aplica quando chegar. */
  async agendarBot(atrasoExtra = 0) {
    if (this.revelando || !this.vezDoBot()) return;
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
    if (jogada.de) this.tabuleiro.anunciar(jogada.de);
    await new Promise((r) => setTimeout(r, 220));
    if (token !== this.tokenBot) return;
    this.jogar(jogada);
  }

  /** Reflete a visão do motor em todos os componentes. */
  atualizarTudo() {
    const v = this.motor.visao();
    this.aplicarNevoa();
    this.atualizarBombing(v);
    this.atualizarClashing(v);
    this.tabuleiro.definirUltimoLance(v.ultimoLance);
    this.tabuleiro.definirXeque(v.xeque);
    this.painel.atualizarHistorico(historicoNevoa(v.historico, this.ladoNevoa()));
    this.painel.atualizarCapturas(v.pecas, this.pecasIniciais);
    this.painel.atualizarRelogios(this.motor.relogio);
    this.tela.querySelector("#btn-desfazer").disabled = this.motor.lances.length === 0 || Boolean(v.pendencia);
    this.painel.atualizarRPG(v.extras);
    atualizarHudCaos(v.extras);
    if (v.resultado && !this.batalha.aberta && !this.animandoClash) this.mostrarFim(v);
    else this.atualizarStatus();
  }

  /** Bombing: paredes, bombas e power-ups no tabuleiro + a barra de quem joga. */
  atualizarBombing(v) {
    if (!this.motor.regras.bombing) { this.tabuleiro.cenario.atualizar(null); return; }
    this.tabuleiro.cenario.atualizar(v.extras);
    const cor = this.corHumano || v.vezDe;
    const casaRei = Object.keys(v.pecas).find((c) => v.pecas[c].cor === cor) || null;
    const minhaVez = !v.resultado && v.vezDe === cor && !this.vezDoBot() && !this.pausado;
    this.barra.atualizar(v.extras, cor, minhaVez, casaRei);
  }

  /** Seleciona o Rei de quem joga (para mostrar as casas com/sem bomba). */
  selecionarRei() {
    const v = this.motor.visao();
    if (v.resultado || this.vezDoBot() || this.tabuleiro.bloqueado) return;
    const casa = Object.keys(v.pecas).find((c) => v.pecas[c].cor === v.vezDe);
    if (casa) this.tabuleiro.selecionar(casa);
  }

  atualizarStatus() {
    const v = this.motor.visao();
    if (v.resultado && !this.animandoClash) return;
    const p = v.pendencia;
    if (p?.tipo === "confronto") {
      const quem = this.bot ? (p.cor === this.bot.cor ? "🤖 O bot decide se confronta…" : "⚔ Investida! Confrontar?") : `⚔ Investida! ${NOME_COR[p.cor]} decidem…`;
      this.painel.definirStatus(quem, "xeque");
      return;
    }
    if (p?.tipo === "batalha") { this.painel.definirStatus("⚔ Batalha em andamento!", "xeque"); return; }
    if (p?.tipo === "duelo") { this.painel.definirStatus("🔫 Tiroteio em andamento!", "xeque"); return; }
    if (this.motor.regras.clashing) {
      if (this.animandoClash) this.painel.definirStatus("⚔ Batalha! As peças agem sozinhas", "xeque");
      else if (this.vezDoBot()) this.painel.definirStatus("🤖 Bot escolhendo as cartas…", "bot");
      else if (this.bot) this.painel.definirStatus("Escolha suas cartas e toque em Pronto", v.vezDe);
      else this.painel.definirStatus(`${NOME_COR[v.vezDe]} escolhem as cartas`, v.vezDe);
      return;
    }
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

  /** Menu de pausa aberto: congela relógio, cancela o bot e trava o tabuleiro. */
  pausar() {
    if (this.motor.resultado) { this.menu.definirSub("Partida encerrada"); return; }
    this.pausado = true;
    this.motor.pausarRelogio();
    this.tokenBot++; // o bot que estava pensando "esquece" a jogada; pensa de novo ao voltar
    this.painel.definirPensando(null);
    this.tabuleiro.bloquear(true);
    this.painel.atualizarRelogios(this.motor.relogio);
    this.atualizarClashing(this.motor.visao());
    const livre = this.config.tempo === "livre";
    this.menu.definirSub(livre ? "Respire fundo… 😌" : "⏱ O relógio está parado");
  }

  retomar() {
    if (!this.pausado) return;
    this.pausado = false;
    if (this.motor.resultado) return;
    this.motor.retomarRelogio();
    if (!this.animandoClash) this.tabuleiro.bloquear(false);
    this.atualizarClashing(this.motor.visao());
    this.atualizarStatus();
    this.agendarBot();
    this.tratarPendencia();
  }

  girarPara(cor) {
    this.tabuleiro.definirOrientacao(cor);
    this.painel.definirOrientacao(cor);
    this.painel.atualizarRelogios(this.motor.relogio);
  }

  /** Desfazer (só contra o bot): volta até ser a vez do humano de novo. */
  desfazer() {
    const n = this.motor.lances.length;
    if (!n || this.motor.pendencia || this.batalha.aberta || this.tiroteio) return;
    this.tokenBot++; // cancela um bot que esteja pensando
    this.pararClash();
    this.painel.definirPensando(null);
    // Se é a vez do humano, o bot já respondeu: volta 2 lances (o dele e o seu).
    let qtd = this.motor.vezDe === this.corHumano && !this.motor.resultado ? 2 : 1;
    if (this.motor.resultado && this.motor.vezDe === this.corHumano) qtd = 2; // levou mate do bot
    qtd = Math.min(qtd, n);
    this.motor.desfazer(qtd);
    this.pararCarta();
    this.fimMostrado = false;
    // NÃO zera this.recompensa: o resultado desta partida já foi registrado e pago.
    // Se zerasse, desfazer + terminar de novo pagaria outra vez (moedas infinitas).
    // Só "Jogar de novo" (novaPartida) começa uma partida que vale moedas de novo.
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
    // Perfil: só partidas contra o bot contam (2 pessoas no mesmo aparelho, não).
    if (this.bot && this.recompensa === undefined) {
      const regras = this.motor.regras;
      this.recompensa = registrarPartida({
        modo: "bot", nivel: this.bot.nivel, nomeNivel: this.bot.nome,
        resultado: humanoVenceu ? "vitoria" : botVenceu ? "derrota" : "empate",
        adversario: this.config.nomes[this.bot.cor], motivo: textoResultado(res), tipoFim: res.tipo,
        lances: this.motor.lances.length,
        batalhas: contarBatalhas(regras.historico?.(this.motor.estado), this.corHumano),
      });
    }
    // (desfez e terminou de novo: as moedas já foram pagas na primeira vez)
    const blocoMoedas = !this.bot ? htmlRecompensa(null, "Partida local não vale moedas — jogue contra o bot ou online para ganhar 🪙")
      : this.recompensaMostrada ? htmlRecompensa(null, "Esta partida já foi registrada: depois de desfazer, o resultado não paga de novo ✔")
      : htmlRecompensa(this.recompensa);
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
        <p class="fim-motivo"></p>
        ${blocoMoedas}`,
      classe: "modal-fim",
      botoes,
      aoAbrir: (raiz) => {
        const n = raiz.querySelector(".fim-nome");
        if (n) n.textContent = nome;
        raiz.querySelector(".fim-motivo").textContent = textoResultado(res);
        if (!this.recompensaMostrada) animarRecompensa(raiz);
        this.recompensaMostrada = Boolean(this.bot);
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
    on("#btn-regras", () => (this.motor.regras.clashing ? abrirRegrasClashing() : this.motor.regras.bombing ? abrirRegrasBombing() : this.motor.regras.gigante ? abrirRegrasGigante() : this.motor.regras.nevoa ? abrirRegrasNevoa() : this.motor.regras.cartas ? abrirRegrasAleatorio() : this.motor.regras.duelo ? abrirRegrasTPS() : abrirRegras()));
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
    this.menu.fechar({ silencioso: true });
    this.pausado = false;
    clearInterval(this.relogioTimer);
    this.tokenBot++;
    this.pararCarta();
    this.pararCortina();
    this.janelaConfronto?.abort();
    this.batalha.destruir();
    this.tiroteio?.destruir();
    this.tiroteio = null;
    this.barra.mostrar(false);
    this.pararClash();
    this.mao.mostrar(false);
    pararMusicaTabuleiro();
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
