/**
 * partidaOnline.js — Tela de uma sala online (para host, jogadores e espectadores).
 *
 * Só desenha a réplica do estado que o ClienteSala mantém e transforma cliques
 * em intenções. NUNCA decide nada sozinha: quem valida é o host.
 *
 * Jogada otimista: ao soltar a peça, a jogada é aplicada localmente (pela
 * interface Regras) e já aparece no tabuleiro; a intenção vai para o host.
 * Se o host confirmar, o estado oficial chega idêntico e nada pisca.
 * Se rejeitar, a peça desliza de volta para onde o estado oficial manda.
 *
 * Xadrez RPG: a decisão de confronto e cada ação da batalha também são
 * intenções (cliente.responder); a batalha que vem no estado oficial é
 * desenhada pela TelaBatalha. O tabuleiro só mostra o resultado da luta
 * depois que a tela da batalha fecha (fanfarra).
 *
 * Chess TPS: depois do confronto vem o tiroteio 3D ao vivo entre os dois
 * jogadores (Tiroteio com rede). O host é o juiz (dueloSala.js): o resultado
 * chega no estado oficial, como qualquer lance; quem assiste só vê o placar.
 */
import { CONFIG } from "../config.js";
import { obterRegras } from "../regras/index.js";
import { corOposta } from "../regras/interface.js";
import { Tabuleiro } from "../ui/tabuleiro.js";
import { PainelPartida } from "../ui/painelPartida.js";
import { tocar } from "../ui/som.js";
import { toast } from "../ui/toast.js";
import { abrirModal } from "../ui/modal.js";
import { confete } from "../ui/efeitos.js";
import { textoResultado, TITULO_RESULTADO } from "./motorPartida.js";
import { criarRelogio } from "./relogio.js";
import { nomeDe, restanteChamada, posicaoNaFila, chaveAposta } from "../sala/estadoSala.js";
import { MenuPausa } from "../ui/menuPausa.js";
import { TelaBatalha } from "../ui/telaBatalha.js";
import { perguntarConfronto, abrirRegras, abrirRegrasTPS } from "../ui/rpgUI.js";
import { revelarCarta, atualizarHudCaos, abrirRegrasAleatorio, fecharCartas } from "../ui/cartasCaos.js";
import { historicoNevoa, abrirRegrasNevoa } from "../ui/nevoaUI.js";
import { abrirRegrasGigante } from "../ui/giganteUI.js";
import { BarraBomba, filtrarBomba, abrirRegrasBombing } from "../ui/bombingUI.js";
import { MaoClashing, animarRodada, abrirRegrasClashing } from "../ui/clashingUI.js";
import { Tiroteio } from "../ui/tiroteio.js";
import {
  registrarPartida, contarBatalhas, avatarHtml, aoMudarPerfil, moedasAtuais,
  reservarAposta, apostaFeita, resolverAposta, partidaCurta, registrarRanqueada,
} from "../perfil/perfil.js";
import { htmlRecompensa, animarRecompensa } from "../ui/telaPerfil.js";
import { htmlFimRanqueada } from "../ui/ranqueadaUI.js";
import { precarregarMusica, tocarMusicaTabuleiro, pararMusicaTabuleiro } from "../ui/musica.js";
import { ChatMesa } from "../ui/chatMesa.js";

const COR_PT = { brancas: "brancas", pretas: "pretas" };
const $ = (s, r = document) => r.querySelector(s);

export class PartidaOnline {
  /**
   * @param {object} o
   * @param {HTMLElement} o.tela      #tela-partida
   * @param {ClienteSala} o.cliente
   * @param {HostSala|null} o.host    presente só no navegador de quem criou a sala
   * @param {()=>void} o.aoSair
   */
  constructor({ tela, cliente, host = null, aoSair }) {
    this.tela = tela;
    this.cliente = cliente;
    this.host = host;
    this.aoSair = aoSair;
    this.regras = obterRegras(cliente.estado.regras);
    this.pecasIniciais = this.regras.pecas(this.regras.estadoInicial());
    this.cacheTabuleiro = { chave: null, estado: null };
    this.chaveExibida = null;  // qual tabuleiro (serializado) está desenhado agora
    this.nExibido = 0;         // quantos lances o tabuleiro desenhado tem
    this.pendente = false;     // jogada otimista aguardando o host
    this.resultadoVisto = null;
    this.empateVisto = null;

    tela.dataset.modo = "online";
    this.painel = new PainelPartida(tela);
    this.tabuleiro = new Tabuleiro($("#tabuleiro", tela), {
      colunas: this.regras.info.colunas,
      linhas: this.regras.info.linhas,
      jogadasLegais: (casa) => {
        if (!this.possoJogar()) return [];
        const l = this.regras.jogadasLegais(this.estadoRegras(), casa);
        return this.regras.bombing ? filtrarBomba(l, this.barra.ligada) : l;
      },
      podeSelecionar: (_c, peca) => this.possoJogar() && peca.cor === this.cliente.minhaCor,
      aoJogar: (j) => this.jogar(j),
      aoClicarCasa: (casa) => this.mao.clicarCasa(casa),
    });
    this.batalha = new TelaBatalha({
      aoComando: (acao) => this.cliente.responder(acao),
      aoFechar: (id) => {
        this.batalhaVista = id;
        tocarMusicaTabuleiro(); // de volta ao tabuleiro: a música calma retoma
        this.desenharTabuleiro();
        this.atualizarStatus();
        this.verificarFim();
      },
    });
    this.batalhaVista = null;     // id da última batalha cuja tela já terminou
    this.confrontoPerguntado = null;
    this.tiroteio = null;         // Chess TPS: tiroteio aberto agora
    this.dueloVisto = null;       // id do último duelo cuja tela já abriu
    this.lutando = Boolean(this.regras.batalha || this.regras.duelo); // variante com confronto
    $("#btn-regras", tela).hidden = !this.lutando && !this.regras.cartas && !this.regras.nevoa && !this.regras.gigante && !this.regras.bombing && !this.regras.clashing;
    this.barra = BarraBomba.da(tela);
    this.barra.mostrar(Boolean(this.regras.bombing));
    this.barra.configurar({ aoMudar: () => this.selecionarRei() });
    // Clashing: mão de cartas; o plano vai para o host como um lance.
    this.tokenClash = 0;
    this.animandoClash = false;
    this.tabuleiro.clash.limpar();
    this.mao = MaoClashing.da(tela);
    this.mao.configurar({ aoEnviar: (j) => this.jogar(j) });
    this.mao.mostrar(Boolean(this.regras.clashing), this.tabuleiro);
    this.cartaVista = null;       // Super Aleatório: n da última carta já mostrada (null = ainda não desenhou)
    this.revelando = false;
    if (this.lutando) precarregarMusica(Boolean(this.regras.duelo));
    tocarMusicaTabuleiro();
    // Celular: online o "menu de pausa" é só um menu — a partida é de duas
    // pessoas, então o relógio continua correndo (e o aviso diz isso).
    this.menu = MenuPausa.da(tela);
    this.menu.configurar({ titulo: "Menu", aoAbrir: () => this.atualizarAvisoMenu() });
    this.ligarBotoes();
    // Chat da mesa (frases prontas, emojis e texto) e torcida de quem não está jogando.
    this.chat = new ChatMesa({
      cliente,
      painel: this.painel,
      podeTorcer: () => this.podeTorcer(),
    });
    this.ligarCliente();
    // Salas com aposta: o host precisa saber quantas fichas eu tenho para me deixar sentar.
    this.pararSaldo = aoMudarPerfil((perfil) => {
      if (this.fechada) return;
      this.cliente.enviarSaldo(perfil.moedas);
      if (this.estado?.config?.aposta) this.desenharSala();
    });
    this.relogioTimer = setInterval(() => {
      this.painel.atualizarRelogios(this.relogioExibido());
      this.atualizarContagens();
    }, 100);
    this.orientacao = null;
    this.atualizar(null, true);
    this.tabuleiro.animarEntrada();
    tocar("inicio");
    window.addEventListener("beforeunload", this.avisoSaida);
  }

  /* ------------------------------------------------------------ dados derivados */

  get estado() { return this.cliente.estado; }
  get partida() { return this.estado?.partida || null; }

  /** Estado das regras da partida oficial (desserializado uma vez por versão). */
  estadoRegras() {
    const p = this.partida;
    // Antes de começar: um tabuleiro de exemplo, sempre o mesmo (o Bombing sorteia um novo a cada chamada).
    if (!p) return (this.estadoPrevia ??= this.regras.estadoInicial());
    if (this.cacheTabuleiro.chave !== p.tabuleiro) {
      this.cacheTabuleiro = { chave: p.tabuleiro, estado: this.regras.desserializar(p.tabuleiro) };
    }
    return this.cacheTabuleiro.estado;
  }

  possoJogar() {
    const p = this.partida;
    const cor = this.cliente.minhaCor;
    const est = this.estadoRegras();
    return Boolean(p && !p.resultado && cor && !this.pendente && !this.regras.pendencia?.(est)
      && (this.regras.podeJogar ? this.regras.podeJogar(est, cor) : this.regras.vezDe(est) === cor));
  }

  relogioExibido() {
    return this.partida?.relogio || criarRelogio(this.estado?.config?.tempo);
  }

  /* ------------------------------------------------------------ rede → tela */

  ligarCliente() {
    const c = this.cliente;
    c.on("estado", (campos) => this.atualizar(campos));
    c.on("rejeitada", (motivo) => {
      toast(`Jogada recusada pelo host: ${motivo}`, "erro");
      tocar("erro");
      this.pendente = false;
      this.chaveExibida = null; // força redesenhar o oficial: a peça volta deslizando
      this.desenharTabuleiro();
    });
    c.on("aviso", (texto, nivel, grupo) => toast(texto, nivel || "info", 3200, grupo));
    c.on("latencia", () => this.atualizarConexao());
    c.on("tt", (m) => this.tiroteio?.receber(m));
    c.on("chat", (m) => this.chat.receber(m));
    c.on("torcida", (m) => this.chat.torcida(m));
    c.on("desconectado", () => this.conexaoPerdida());
  }

  atualizar(campos, primeira = false) {
    if (!this.estado) return;
    const minha = this.cliente.minhaCor;
    const orient = minha || (this.orientacao || "brancas");
    if (orient !== this.orientacao) {
      this.orientacao = orient;
      this.tabuleiro.definirOrientacao(orient);
      this.painel.definirOrientacao(orient);
    }
    const mudou = (...ks) => primeira || !campos || ks.some((k) => k in campos);
    if (mudou("participantes", "mesa", "hostId", "fila", "espectadores", "chamada")) {
      const e = this.estado;
      const nome = (cor) => {
        const id = e.mesa[cor];
        if (!id) return "Assento livre";
        return `${id === e.hostId ? "👑 " : ""}${nomeDe(e, id)}${id === this.cliente.meuId ? " (você)" : ""}`;
      };
      // meu cartão mostra o avatar do perfil
      const minhaCor = this.cliente.minhaCor;
      this.painel.definirJogadores({ brancas: nome("brancas"), pretas: nome("pretas") },
        { avatares: minhaCor ? { [minhaCor]: avatarHtml() } : {} });
      this.desenharSala();
    }
    if (primeira) {
      // Entrou com uma batalha já terminada no estado: não reprisa a luta.
      const b = this.regras.batalha?.(this.estadoRegras());
      if (b?.fim) this.batalhaVista = b.id;
      // ...nem entra num tiroteio que já estava rolando
      const d = this.regras.duelo?.(this.estadoRegras());
      if (d) this.dueloVisto = d.id;
    }
    if (primeira || !campos || "partida" in campos) {
      this.pendente = false;
      this.desenharTabuleiro();
    }
    this.verificarAposta(); // antes do verificarFim: a aposta precisa estar no pote para ser paga
    // Começou outra partida: a janela de resultado da anterior perde o sentido.
    if (this.partida && !this.partida.resultado) this.fecharJanelaFim();
    if (mudou("partida", "mesa", "propostaEmpate", "revanche", "fila", "chamada")) {
      this.atualizarStatus();
      this.atualizarBotoes();
      this.verificarEmpate();
      this.verificarFim();
      this.verificarChamada();
    }
    this.atualizarConexao();
    this.chat.atualizar();
  }

  /** Torcer: só quem não está sentado, com partida rolando entre duas pessoas na mesa. */
  /** Névoa: quem joga só vê o próprio lado; quem assiste (e o fim da partida) vê tudo. */
  ladoNevoa() {
    const p = this.partida;
    return this.regras.nevoa && p && !p.resultado ? this.cliente.minhaCor || null : null;
  }

  podeTorcer() {
    const e = this.estado, p = this.partida;
    return Boolean(e && p && !p.resultado && !this.cliente.minhaCor && e.mesa.brancas && e.mesa.pretas);
  }

  desenharTabuleiro() {
    const p = this.partida;
    const chave = p ? p.tabuleiro : "inicial";
    const est = this.estadoRegras();
    const nLances = p?.lances?.length || 0;
    // Perfil: só paga moedas de uma partida que eu estava jogando (não de uma que já terminou quando entrei).
    if (p && !p.resultado && this.cliente.minhaCor) this.jogueiEsta = this.ranqJoguei = this.cliente.minhaCor;
    if (this.lutando && this.tratarRPG(est)) return; // a tela da batalha/tiroteio está no comando
    if (this.animandoClash) return; // Clashing: a rodada está passando na tela; redesenha no fim
    const extras = this.regras.extras?.(est) || null;
    const nCarta = extras?.carta?.n || 0;
    this.tabuleiro.definirNevoa(this.ladoNevoa(), this.regras.visao);
    if (chave !== this.chaveExibida) {
      const pecas = this.regras.pecas(est);
      if (nLances === this.nExibido + 1) {
        const lance = p.lances[nLances - 1];
        // Super Aleatório: saiu carta neste lance → o lance, a carta virando e só depois o efeito.
        const novaCarta = this.cartaVista !== null && nCarta !== this.cartaVista;
        // Defesa venceu a batalha (ou a Contra-Captura matou o atacante): ninguém desliza.
        const animado = (lance.batalha && !lance.batalha.capturou) || lance.semDeslize ? null : lance;
        if (lance.clashing) {
          if (lance.rodada) this.animarClash(extras);
          else tocar("carta");
        } else {
          this.tabuleiro.render(novaCarta && extras.pecasAntes ? extras.pecasAntes : pecas, { lance: animado });
          this.somDoLance(lance, est);
        }
        if (novaCarta) this.mostrarCarta(extras.carta);
      } else if (nLances === 0 && this.nExibido > 0) {
        // Partida nova (revanche / outra dupla): peças voltam e caem de novo.
        this.tabuleiro.limparFim();
        this.tabuleiro.render(pecas, { animar: false });
        this.tabuleiro.animarEntrada();
        tocar("inicio");
        this.resultadoVisto = null;
      } else {
        this.tabuleiro.render(pecas, { animar: this.chaveExibida !== null });
      }
      this.chaveExibida = chave;
      this.nExibido = nLances;
    }
    this.atualizarBombing(est, extras);
    this.atualizarClashing(est, extras);
    if (!this.revelando) this.cartaVista = nCarta; // entrou no meio / ressincronizou: não reprisa carta velha
    this.tabuleiro.definirUltimoLance(p?.lances?.[nLances - 1] || null);
    this.tabuleiro.definirXeque(this.regras.casaEmXeque(est));
    this.painel.atualizarHistorico(historicoNevoa(this.regras.historico(est), this.ladoNevoa()));
    this.painel.atualizarCapturas(this.regras.pecas(est), this.pecasIniciais);
    this.painel.atualizarRPG(extras);
    if (!this.revelando) atualizarHudCaos(extras);
    this.tabuleiro.bloquear(!p || Boolean(p.resultado) || this.revelando);
  }

  /**
   * Xadrez RPG: confronto pendente (marca o tabuleiro e pergunta ao dono da
   * peça atacada) e batalha (abre/atualiza a tela). Devolve true quando o
   * tabuleiro deve esperar a tela da batalha terminar.
   */
  tratarRPG(est) {
    const p = this.partida;
    const pend = this.regras.pendencia(est);
    const b = this.regras.batalha?.(est);
    this.tabuleiro.marcarConfronto(pend?.tipo === "confronto" ? pend : null);

    // Decisão de confronto: só quem é dono da peça atacada responde.
    const chaveConf = pend?.tipo === "confronto" ? `${p.lances.length}|${pend.de}${pend.para}` : null;
    if (chaveConf !== this.confrontoPerguntado) {
      this.janelaConfronto?.abort();
      this.confrontoPerguntado = chaveConf;
      if (chaveConf && pend.cor === this.cliente.minhaCor && !p.resultado) {
        const ctrl = (this.janelaConfronto = new AbortController());
        const contra = this.regras.extras(est).contra[pend.cor];
        perguntarConfronto(pend, { contra, cancelar: ctrl.signal, tiroteio: Boolean(this.regras.duelo) }).then((sim) => {
          if (!ctrl.signal.aborted) this.cliente.responder({ confrontar: sim });
        });
      } else if (chaveConf) tocar("investida");
    }

    if (this.regras.duelo) return this.tratarDuelo(est);
    if (p?.resultado && this.batalha.aberta && !b?.fim) this.batalha.destruir(); // abandono no meio da luta
    if (!b || b.id === this.batalhaVista || p?.resultado && !b.fim) return false;
    const e = this.estado;
    this.batalha.sincronizar(b, {
      lado: this.cliente.minhaCor || this.orientacao || "brancas",
      controla: (cor) => cor === this.cliente.minhaCor,
      rotuloEspera: (cor) => `⏳ ${nomeDe(e, e.mesa[cor])} está escolhendo…`,
    });
    return Boolean(b.fim); // luta acabou mas a tela ainda mostra a fanfarra: o tabuleiro espera
  }

  /**
   * Chess TPS: abre o tiroteio ao vivo para os dois jogadores do duelo. Devolve
   * true enquanto a tela estiver aberta (o tabuleiro espera o fim para animar).
   */
  tratarDuelo(est) {
    const p = this.partida;
    const d = this.regras.duelo(est);
    // partida acabou com o duelo ainda pendente (abandono no meio): fecha na hora
    if (p?.resultado && d && this.tiroteio) { this.tiroteio.destruir(); this.tiroteio = null; return false; }
    const minha = this.cliente.minhaCor;
    if (d && d.id !== this.dueloVisto && !p?.resultado) {
      this.dueloVisto = d.id;
      if (minha && (d.a.cor === minha || d.b.cor === minha)) this.abrirTiroteio(d, minha);
      else tocar("investida");
    }
    return Boolean(this.tiroteio);
  }

  async abrirTiroteio(d, minha) {
    const e = this.estado;
    const idEle = e.mesa[corOposta(minha)];
    // Mesa com bot: o tiroteio é contra a IA, aqui mesmo; só o resultado vai ao host.
    const bot = e.participantes[idEle]?.bot ? e.participantes[idEle] : null;
    const t = new Tiroteio({
      duelo: d, lado: minha,
      nomeEle: nomeDe(e, idEle),
      ...(bot ? { nivel: bot.tiro || "medio" } : { rede: { enviar: (msg) => this.cliente.tiroteio(msg) } }),
    });
    this.tiroteio = t;
    this.menu.fechar({ silencioso: true });
    this.chat?.fecharPainel();
    pararMusicaTabuleiro(200);
    this.atualizarStatus();
    const r = await t.abrir(); // online, o resultado que vale vem do host, no estado
    if (bot && r && this.tiroteio === t) this.cliente.tiroteio({ k: "resultadoBot", d: d.id, ha: r.hpAtacante, hb: r.hpDefensor });
    if (this.tiroteio !== t) return;
    this.tiroteio = null;
    if (this.fechada) return;
    tocarMusicaTabuleiro();
    this.desenharTabuleiro();
    this.atualizarStatus();
    this.verificarFim();
  }

  somDoLance(lance, est) {
    if (this.regras.casaEmXeque(est)) tocar("xeque");
    else if (lance.captura) tocar("capturar");
    else if (lance.san?.startsWith("O-")) tocar("roque");
    else tocar("mover");
  }

  /** Bombing: cenário no tabuleiro e a barra com os meus poderes. */
  atualizarBombing(est, extras, podeAgir = this.possoJogar()) {
    if (!this.regras.bombing) return;
    this.tabuleiro.cenario.atualizar(extras);
    const cor = this.cliente.minhaCor || this.regras.vezDe(est);
    const pecas = this.regras.pecas(est);
    const casaRei = Object.keys(pecas).find((c) => pecas[c].cor === cor) || null;
    this.barra.atualizar(extras, cor, podeAgir, casaRei);
  }

  /** Clashing: a rodada fechou — as peças lutam na tela; depois mostra o estado de agora. */
  async animarClash(extras) {
    if (!extras?.anterior) return;
    const token = ++this.tokenClash;
    this.animandoClash = true;
    this.tabuleiro.bloquear(true);
    this.atualizarClashing(this.estadoRegras(), extras, false);
    this.atualizarStatus();
    try {
      await animarRodada(this.tabuleiro, extras.anterior, () => token !== this.tokenClash || this.fechada);
    } catch (err) { console.error(err); }
    if (token !== this.tokenClash || this.fechada) return;
    this.animandoClash = false;
    this.tabuleiro.render(this.regras.pecas(this.estadoRegras()));
    this.desenharTabuleiro();
    this.atualizarStatus();
    this.verificarFim();
  }

  atualizarClashing(est, extras, pode = this.possoJogar()) {
    if (!this.regras.clashing || !extras) return;
    const p = this.partida;
    const minha = this.cliente.minhaCor;
    this.mao.mostrar(Boolean(minha), this.tabuleiro); // quem assiste não vê a mão de ninguém
    if (!this.animandoClash) {
      this.tabuleiro.clash.muralhas(extras.muralhas);
      this.tabuleiro.clash.ordem(p && !p.resultado ? extras.ordem : null); // quem age primeiro na próxima batalha
    }
    if (!minha) return;
    const aviso = this.animandoClash ? "⚔ As peças estão lutando…" : !p ? "A partida ainda não começou"
      : p.resultado ? "Partida encerrada"
      : "✔ Pronto! Assim que o rival confirmar, as peças se movem";
    this.mao.atualizar(extras, minha, pode && !this.animandoClash, this.regras.pecas(est), aviso);
  }

  selecionarRei() {
    if (!this.possoJogar()) return;
    const pecas = this.regras.pecas(this.estadoRegras());
    const casa = Object.keys(pecas).find((c) => pecas[c].cor === this.cliente.minhaCor);
    if (casa) this.tabuleiro.selecionar(casa);
  }

  /** Clique/arrasto do jogador: otimista na tela, intenção para o host. */
  jogar(jogada) {
    if (!this.possoJogar()) return false;
    const r = this.regras.aplicar(this.estadoRegras(), jogada, this.cliente.minhaCor);
    if (r.erro) return false;
    if (this.regras.clashing) {
      // Plano escondido: só o host (e eu) sabemos. Se fechou a rodada, a batalha passa já.
      this.chaveExibida = this.regras.serializar(r.estado);
      this.nExibido += 1;
      this.pendente = true;
      this.cliente.jogar(jogada);
      const extras = this.regras.extras(r.estado);
      if (r.lance.rodada) this.animarClash(extras);
      else { tocar("carta"); this.atualizarClashing(r.estado, extras, false); }
      if (!r.lance.rodada) this.painel.definirStatus("✔ Pronto! Esperando o rival confirmar…", "bot");
      return true;
    }
    if (r.lance.pendente) {
      // Investida sobre quem tem contra-ataque: a peça só anda depois da decisão.
      this.tabuleiro.voltar(this.tabuleiro.els[jogada.de]);
      this.pendente = true;
      this.cliente.jogar(jogada);
      tocar("investida");
      this.painel.definirStatus("⚔ Investida! Esperando a decisão…", "xeque");
      return true;
    }
    this.tabuleiro.render(this.regras.pecas(r.estado), { lance: r.lance });
    this.barra.definir(false);
    this.atualizarBombing(r.estado, this.regras.extras?.(r.estado) || null, false);
    this.somDoLance(r.lance, r.estado);
    this.tabuleiro.definirUltimoLance(r.lance);
    this.tabuleiro.definirXeque(this.regras.casaEmXeque(r.estado));
    this.chaveExibida = this.regras.serializar(r.estado); // igual ao que o host vai mandar
    this.nExibido += 1;
    this.pendente = true;
    this.cliente.jogar(jogada);
    this.painel.definirStatus("Enviando lance…", "bot");
    return true;
  }

  /* ------------------------------------------------------------ painel lateral */

  atualizarStatus() {
    const e = this.estado;
    const p = this.partida;
    const minha = this.cliente.minhaCor;
    const eu = this.cliente.meuId;
    const posFila = posicaoNaFila(e, eu);
    const sentados = (e.mesa.brancas ? 1 : 0) + (e.mesa.pretas ? 1 : 0);
    // Alguém foi chamado da fila para um assento vago.
    if (e.chamada && (!p || p.resultado || sentados < 2)) {
      if (e.chamada.id === eu) this.painel.definirStatus("🔔 Sua vez! Sente-se para jogar", "xeque");
      else this.painel.definirStatus(`⏳ Chamando ${nomeDe(e, e.chamada.id)} para sentar…`, "bot");
      return;
    }
    if (!p) {
      const podeSentar = !minha && sentados < 2 && !e.fila.length;
      this.painel.definirStatus(podeSentar ? "Sente-se para jogar! 🪑" : posFila ? `🎫 Você é o #${posFila} da fila` : `Aguardando jogadores… (${sentados}/2)`, "bot");
      return;
    }
    if (p.resultado && !this.animandoClash) {
      const fimMesa = sentados < 2;
      const gira = e.fila.length && !fimMesa;
      this.painel.definirStatus(`${textoResultado(p.resultado)}${gira ? " · 🔄 a mesa vai girar" : fimMesa ? " · aguardando jogadores" : ""}`, "fim");
      return;
    }
    const est = this.estadoRegras();
    const pend = this.regras.pendencia?.(est);
    if (pend?.tipo === "confronto") {
      this.painel.definirStatus(pend.cor === minha ? "⚔ Investida! Confrontar?" : `⚔ Investida! ${nomeDe(e, e.mesa[pend.cor])} decide…`, "xeque");
      return;
    }
    if (pend?.tipo === "batalha") { this.painel.definirStatus("⚔ Batalha em andamento!", "xeque"); return; }
    if (pend?.tipo === "duelo" || this.tiroteio) { this.painel.definirStatus("🔫 Tiroteio em andamento!", "xeque"); return; }
    const vez = this.regras.vezDe(est);
    if (this.regras.clashing) {
      const pronto = this.regras.extras(est).pronto;
      const outra = minha === "brancas" ? "pretas" : "brancas";
      const rival = nomeDe(e, e.mesa[outra]);
      if (this.animandoClash) this.painel.definirStatus("⚔ Batalha! As peças agem sozinhas", "xeque");
      else if (minha && (this.pendente || pronto[minha])) this.painel.definirStatus(`✔ Pronto! Esperando ${rival} confirmar…`, minha);
      else if (minha) this.painel.definirStatus(pronto[outra] ? `✔ ${rival} já confirmou! Escolha suas cartas` : "Escolha suas cartas e toque em Pronto", minha);
      else this.painel.definirStatus(`${posFila ? `🎫 #${posFila} na fila` : "👁 Assistindo"} · os dois escolhem as cartas`, vez);
      return;
    }
    const xeque = this.regras.casaEmXeque(est);
    const nomeVez = nomeDe(e, e.mesa[vez]);
    if (minha === vez) this.painel.definirStatus(xeque ? "Xeque! Defenda seu rei!" : "Sua vez!", xeque ? "xeque" : vez);
    else if (minha) this.painel.definirStatus(xeque ? `Xeque em ${nomeVez}!` : `Vez de ${nomeVez}`, xeque ? "xeque" : vez);
    else this.painel.definirStatus(`${posFila ? `🎫 #${posFila} na fila` : "👁 Assistindo"} · ${xeque ? "xeque! " : ""}vez de ${nomeVez}`, xeque ? "xeque" : vez);
  }

  desenharSala() {
    const e = this.estado;
    $("#sala-nome", this.tela).textContent = e.config.nome;
    $("#sala-codigo", this.tela).textContent = e.salaId;
    const eu = this.cliente.meuId;
    const minha = this.cliente.minhaCor;
    // Sala com aposta: valor, pote e se eu tenho fichas para jogar.
    const aposta = e.config.aposta || 0;
    const semFichas = aposta > 0 && moedasAtuais() < aposta;
    const caixaAposta = $("#sala-aposta", this.tela);
    caixaAposta.hidden = !aposta;
    if (aposta) {
      caixaAposta.innerHTML = `<span>🎰 Aposta <b>${aposta}</b> 🪙 cada</span><span>Pote <b>${aposta * 2}</b> 🪙</span>`
        + `<small>Vitória leva o pote · empate ou afogamento devolve · sair no meio perde</small>`;
    }
    const pessoa = (id, extra = "") => {
      const li = document.createElement("li");
      li.className = "pessoa";
      if (aposta && e.participantes[id]) extra += `<small class="pessoa-fichas">🪙 ${Number(e.participantes[id].moedas) || 0}</small>`;
      li.innerHTML = `<span class="pessoa-nome"></span>${extra}`;
      li.firstChild.textContent = `${id === e.hostId ? "👑 " : ""}${nomeDe(e, id)}${id === eu ? " (você)" : ""}`;
      if (id === eu) li.classList.add("eu");
      return li;
    };
    const mesa = $("#sala-mesa", this.tela);
    mesa.innerHTML = "";
    for (const cor of ["brancas", "pretas"]) {
      const id = e.mesa[cor];
      const icone = `<i class="bolinha ${cor}"></i>`;
      if (id) {
        const li = pessoa(id);
        li.insertAdjacentHTML("afterbegin", icone);
        mesa.appendChild(li);
      } else {
        const li = document.createElement("li");
        li.className = "pessoa livre";
        li.innerHTML = `${icone}<span class="pessoa-nome">Assento livre</span>`;
        // Com gente na fila, ninguém senta direto: a vez é de quem espera.
        const souChamado = e.chamada?.id === eu;
        if (!minha && ((!e.fila.length && !e.chamada) || souChamado)) {
          const b = document.createElement("button");
          b.className = "botao primario mini";
          b.textContent = semFichas ? `Faltam 🪙 ${aposta - moedasAtuais()}` : "Sentar";
          b.disabled = semFichas;
          b.onclick = () => { this.menu.fechar({ silencioso: true }); tocar("pop"); this.cliente.sentar(souChamado ? undefined : cor); };
          li.appendChild(b);
        }
        mesa.appendChild(li);
      }
    }
    // Fila numerada; quem foi chamado ganha o sininho com a contagem regressiva.
    const vagas = e.config.vagasFila;
    const fila = $("#sala-fila", this.tela);
    fila.innerHTML = "";
    e.fila.forEach((id, i) => {
      const li = pessoa(id);
      li.insertAdjacentHTML("afterbegin", `<b class="pos-fila">${i + 1}</b>`);
      if (e.chamada?.id === id) {
        li.classList.add("chamado");
        li.insertAdjacentHTML("beforeend", `<span class="selo-chamado">🔔 <b class="contagem-chamada"></b>s</span>`);
      }
      fila.appendChild(li);
    });
    if (!e.fila.length) fila.innerHTML = `<li class="pessoa vazia">Ninguém na fila</li>`;
    $("#sala-qtd-fila", this.tela).textContent = `(${e.fila.length}/${vagas})`;

    // Botão da fila: some para quem está sentado e quando dá para sentar direto.
    const naFila = e.fila.includes(eu);
    const sentaDireto = (!e.mesa.brancas || !e.mesa.pretas) && !e.fila.length && !e.chamada;
    const bf = $("#btn-fila", this.tela);
    const cheia = !naFila && e.fila.length >= vagas;
    bf.hidden = Boolean(minha) || (!naFila && sentaDireto) || Boolean(e.config.ranqueada);
    const bloqueado = !naFila && (cheia || semFichas);
    bf.disabled = bloqueado;
    bf.classList.toggle("primario", !bloqueado && !naFila);
    bf.classList.toggle("secundario", naFila || bloqueado);
    bf.textContent = naFila ? `Sair da fila (#${posicaoNaFila(e, eu)})` : cheia ? "Fila cheia" : semFichas ? `🪙 Precisa de ${aposta} fichas` : "🎫 Entrar na fila";
    this.atualizarContagens();

    const lista = $("#sala-espectadores", this.tela);
    lista.innerHTML = "";
    for (const id of e.espectadores) lista.appendChild(pessoa(id));
    if (!e.espectadores.length) lista.innerHTML = `<li class="pessoa vazia">Ninguém assistindo</li>`;
    $("#sala-qtd-espectadores", this.tela).textContent = `(${e.espectadores.length})`;
  }

  atualizarBotoes() {
    const p = this.partida;
    const e = this.estado;
    const minha = this.cliente.minhaCor;
    const emJogo = Boolean(p && !p.resultado);
    const mostrar = (id, sim) => { $(id, this.tela).hidden = !sim; };
    mostrar("#btn-empate", minha && emJogo);
    mostrar("#btn-desistir", minha && emJogo);
    const rq = Boolean(e.config.ranqueada);
    mostrar("#btn-revanche", !rq && minha && p?.resultado && e.mesa.brancas && e.mesa.pretas && !e.fila.length);
    mostrar("#btn-levantar", !rq && minha && !emJogo);
    mostrar("#btn-girar", !minha);
    const empate = $("#btn-empate", this.tela);
    empate.disabled = e.propostaEmpate === minha;
    empate.lastChild.textContent = e.propostaEmpate === minha ? " Proposto…" : " Empate";
    const rev = $("#btn-revanche", this.tela);
    const pedi = e.revanche?.includes(this.cliente.meuId);
    rev.disabled = pedi;
    rev.lastChild.textContent = pedi ? " Aguardando…" : " Revanche";
    $("#btn-sair-texto", this.tela).textContent = rq ? "Sair" : this.host ? "Encerrar sala" : "Sair da sala";
  }

  /** Frase do menu de pausa: quem está jogando precisa saber que o tempo corre. */
  atualizarAvisoMenu() {
    const p = this.partida;
    const jogando = Boolean(this.cliente.minhaCor && p && !p.resultado);
    const pos = this.cliente.minhaPosicaoFila;
    if (jogando) this.menu.definirSub("⚠ A partida continua: o seu relógio não para!", true);
    else if (pos) this.menu.definirSub(`🎫 Você é o #${pos} da fila`);
    else this.menu.definirSub(`Sala ${this.estado.config.nome} · código ${this.estado.salaId}`);
  }

  atualizarConexao() {
    const el = document.getElementById("conexao");
    el.hidden = false;
    el.classList.remove("p2p", "relay", "host");
    const tipo = this.cliente.tipoConexao;
    const ms = this.cliente.latencia;
    // texto curto aparece no celular (CSS), para caber no topo junto com as moedas
    let texto, curto, classe;
    if (tipo === "local") { texto = "Você é o host 👑"; curto = "Host 👑"; classe = "host"; }
    else if (tipo === "p2p") { texto = "P2P direto"; curto = "P2P"; classe = "p2p"; }
    else { texto = "via servidor (plano B)"; curto = "Servidor"; classe = "relay"; }
    el.classList.add(classe);
    el.title = texto;
    el.querySelector(".conexao-texto").innerHTML = `<span class="cx-longo">${texto}</span><span class="cx-curto">${curto}</span>`;
    el.querySelector(".conexao-ping").textContent = tipo !== "local" && ms != null ? `${ms} ms` : "";
  }

  /* ------------------------------------------------------------ empate e fim */

  async verificarEmpate() {
    const e = this.estado;
    const minha = this.cliente.minhaCor;
    const proposta = e.propostaEmpate;
    if (!minha || !proposta || proposta === minha || this.empateVisto === this.partida?.lances?.length) return;
    this.empateVisto = this.partida?.lances?.length;
    tocar("pop");
    const nome = nomeDe(e, e.mesa[corOposta(minha)]);
    const ok = await abrirModal({
      titulo: "Proposta de empate",
      conteudo: `<p><strong class="nome-empate"></strong> propõe empate. Aceita?</p>`,
      aoAbrir: (r) => { r.querySelector(".nome-empate").textContent = nome; },
      botoes: [{ texto: "Recusar", valor: false, classe: "secundario" }, { texto: "Aceitar empate", valor: true, classe: "primario" }],
    });
    if (this.estado?.propostaEmpate === proposta && ok !== null) this.cliente.responderEmpate(Boolean(ok));
  }

  /**
   * Registra o fim no perfil e resolve a aposta — UMA vez por resultado, e já
   * na chegada do resultado (antes de fanfarras e animações): sair da sala logo
   * depois não pode fazer ninguém perder o prêmio. Devolve o HTML das moedas.
   */
  pagarFim() {
    const p = this.partida;
    const res = p.resultado;
    const chave = p.tabuleiro + res.tipo;
    if (this.pagamento?.chave === chave) return this.pagamento;
    const e = this.estado;
    const eu = this.cliente.meuId;
    // Lado da aposta: quem estava sentado quando a partida começou.
    const ladoAposta = e.aposta?.brancas === eu ? "brancas" : e.aposta?.pretas === eu ? "pretas" : null;
    const minha = this.cliente.minhaCor || ladoAposta;
    const venci = Boolean(minha && res.vencedor === minha);
    const perdi = Boolean(minha && res.vencedor && res.vencedor !== minha);
    const resultado = venci ? "vitoria" : perdi ? "derrota" : "empate";
    let html = "";
    const chaveAp = ladoAposta ? chaveAposta(e) : null;
    const lances = p.lances?.length || 0;
    // Defesa: entrou e desistiu/saiu antes de LANCES_MINIMOS → partida anulada
    // (ninguém ganha o pote; cada um recebe as suas fichas de volta).
    const anulada = Boolean(minha) && partidaCurta(lances, res.tipo);
    if (minha && this.jogueiEsta === minha) {
      this.jogueiEsta = null;
      const outra = minha === "brancas" ? "pretas" : "brancas";
      const adv = e.mesa[outra] || e.aposta?.[outra];
      const r = registrarPartida({
        modo: "online", resultado,
        adversario: adv ? nomeDe(e, adv) : "", motivo: textoResultado(res), tipoFim: res.tipo,
        lances, adversarioId: adv || undefined,
        batalhas: contarBatalhas(this.regras.historico?.(this.estadoRegras()), minha),
        chave: `${e.hostId}:${hashTexto(p.tabuleiro)}:${res.tipo}`,
        aposta: chaveAp || undefined,
      });
      html = htmlRecompensa(r);
    } else if (chaveAp) {
      const r = resolverAposta(chaveAp, resultado, res.tipo, lances);
      if (r) html = htmlRecompensa(r);
    }
    if (minha && this.ranqueada) {
      // Ranqueada: partida curta vale troféus igual (desistir logo de cara é derrota); só as moedas ficam de fora.
      const trofeus = this.pagarRanqueada(p, res, minha);
      // afogamento na ranqueada tem lado: quem afogou o outro ganha (+19), o afogado perde (−19)
      const afogou = res.tipo === "afogamento" ? this.regras.vezDe(this.estadoRegras()) !== minha : null;
      const v = afogou ?? venci, d = afogou === null ? perdi : !afogou;
      this.pagamento = { chave, html: trofeus + (anulada ? "" : html), minha, venci: v, perdi: d, anulada: false };
      return this.pagamento;
    }
    this.pagamento = { chave, html, minha, venci: venci && !anulada, perdi: perdi && !anulada, anulada };
    return this.pagamento;
  }

  /** Ranqueada: troféus da partida (uma vez por partida; afogamento vale menos). */
  get ranqueada() { return this.estado?.config?.ranqueada || null; }

  pagarRanqueada(p, res, minha) {
    const rq = this.ranqueada;
    const eu = this.cliente.meuId;
    if (!rq?.jogadores?.[eu] || res.tipo === "cancelada") return "";
    if (this.ranqJoguei !== minha) return this.ranqResultado ? htmlFimRanqueada(this.ranqResultado) : "";
    const outra = minha === "brancas" ? "pretas" : "brancas";
    let resultado = res.vencedor === minha ? "vitoria" : res.vencedor ? "derrota" : "empate";
    const afogamento = res.tipo === "afogamento";
    // Afogamento: quem ficou sem lance (a vez era dele) perde 19; quem afogou ganha 19.
    if (afogamento) resultado = this.regras.vezDe(this.estadoRegras()) === minha ? "derrota" : "vitoria";
    const advId = Object.keys(rq.jogadores).find((id) => id !== eu);
    const adv = rq.jogadores[advId] || {};
    const r = registrarRanqueada({
      chave: `ranq:${this.estado.hostId}:${hashTexto(p.tabuleiro)}:${res.tipo}`,
      resultado, afogamento, trofeusAdversario: adv.trofeus, adversario: adv.nome || nomeDe(this.estado, this.estado.mesa[outra]),
      variante: this.estado.config.variante,
    });
    if (r) this.ranqResultado = r;
    return htmlFimRanqueada(r || this.ranqResultado);
  }

  async verificarFim() {
    const p = this.partida;
    if (!p?.resultado) return;
    const chave = p.tabuleiro + p.resultado.tipo;
    if (this.resultadoVisto === chave) return;
    const { html: blocoMoedas, minha, venci, perdi, anulada } = this.pagarFim();
    if (this.batalha.aberta || this.tiroteio || this.animandoClash) return; // o rei caiu na batalha: o resultado aparece depois da fanfarra
    this.resultadoVisto = chave;
    const res = p.resultado;
    const e = this.estado;
    const est = this.estadoRegras();

    if (res.tipo === "xequeMate") this.tabuleiro.definirMate(this.regras.casaEmXeque(est));
    await new Promise((r) => setTimeout(r, res.tipo === "xequeMate" ? 1300 : 400));
    if (this.resultadoVisto !== chave || this.fechada) return;

    if (venci || (!minha && res.vencedor)) { tocar("vitoria"); confete(); } else if (perdi) tocar("erro"); else tocar("empate");
    const nomeV = res.vencedor ? nomeDe(e, e.mesa[res.vencedor] || e.aposta?.[res.vencedor]) : "";
    const icone = anulada ? "🚫" : venci ? "🏆" : perdi ? "😵" : res.vencedor ? "🏆" : "🤝";
    const frase = anulada ? "Partida anulada: curta demais" : venci ? "Você venceu!" : perdi ? "Não foi desta vez…" : res.vencedor ? `${nomeV} venceu!` : "Ninguém perdeu hoje.";
    const botoes = [{ texto: "Fechar", valor: "fechar", classe: "secundario" }];
    const gira = e.fila.length > 0;
    if (this.ranqueada) {
      botoes[0].texto = "Sair";
      botoes.push({ texto: "🏆 Jogar de novo", valor: "ranqueada", classe: "primario" });
    } else if (this.cliente.minhaCor && e.mesa.brancas && e.mesa.pretas && !gira) botoes.push({ texto: "⚔ Revanche", valor: "revanche", classe: "primario" });
    this.fecharJanelaFim();
    const ctrl = new AbortController();
    this.janelaFim = ctrl;
    const escolha = await abrirModal({
      titulo: TITULO_RESULTADO[res.tipo] || "Fim de jogo",
      classe: "modal-fim",
      cancelar: ctrl.signal,
      conteudo: `<div class="fim-icone ${perdi ? "aperto" : "trofeu"}">${icone}</div><p class="fim-texto"></p><p class="fim-motivo"></p>${blocoMoedas}${gira ? `<p class="fim-gira">🔄 Tem gente na fila: a mesa vai girar</p>` : ""}`,
      aoAbrir: (r) => {
        r.querySelector(".fim-texto").textContent = frase;
        r.querySelector(".fim-motivo").textContent = textoResultado(res);
        animarRecompensa(r);
      },
      botoes,
    });
    if (this.janelaFim === ctrl) this.janelaFim = null;
    if (escolha === "revanche") this.cliente.pedirRevanche();
    if (this.ranqueada && !this.fechada && this.janelaFim === null && !ctrl.signal.aborted) {
      this.procurarDeNovo = escolha === "ranqueada";
      this.sair();
    }
  }

  /**
   * Sala com aposta: ao ver começar uma partida em que estou sentado, minhas
   * fichas vão para o pote (uma vez só por partida, mesmo reconectando).
   */
  verificarAposta() {
    const e = this.estado;
    const a = e?.aposta;
    const p = this.partida;
    if (!a || !p) return;
    const eu = this.cliente.meuId;
    if (a.brancas !== eu && a.pretas !== eu) return;
    const chave = chaveAposta(e);
    if (apostaFeita(chave)) return;
    // Se a partida já acabou antes de eu ver um lance, reserva igual: o fim paga certo.
    // O aviso do pote já vem junto com "Partida começou" (do host): aqui não repete.
    reservarAposta(chave, a.valor);
  }

  fecharJanelaFim() {
    this.janelaFim?.abort();
    this.janelaFim = null;
  }

  /* ------------------------------------------------------------ fila: chamada */

  /** "Sua vez! Sentar?" — abre quando a chamada do estado é para mim. */
  async verificarChamada() {
    const c = this.estado?.chamada;
    if (!c || c.id !== this.cliente.meuId) {
      // A chamada acabou (aceitei, recusei, expirou...): fecha o aviso se estiver aberto.
      this.chamadaAberta?.abort();
      this.chamadaAberta = null;
      return;
    }
    if (this.chamadaVista === c.n || this.fechada) return;
    this.chamadaVista = c.n;
    this.menu.fechar({ silencioso: true });
    this.fecharJanelaFim(); // o aviso da chamada é o que importa agora
    const ctrl = new AbortController();
    this.chamadaAberta = ctrl;
    tocar("inicio");
    try { navigator.vibrate?.([120, 60, 120]); } catch { /* sem vibração */ }
    const ok = await abrirModal({
      titulo: "Sua vez! Sentar?",
      classe: "modal-chamada",
      fechavel: false,
      cancelar: ctrl.signal,
      conteudo: `
        <div class="chamada-icone">🪑</div>
        <p class="chamada-texto">Chegou a sua vez de jogar de <strong class="chamada-cor"></strong>!</p>
        <div class="chamada-barra"><i></i></div>
        <p class="chamada-tempo"><b class="contagem-chamada"></b> s para aceitar</p>`,
      aoAbrir: (r) => {
        r.querySelector(".chamada-cor").textContent = c.cor;
        this.atualizarContagens();
      },
      botoes: [
        { texto: "Agora não", valor: false, classe: "secundario" },
        { texto: "🪑 Sentar!", valor: true, classe: "primario" },
      ],
    });
    if (this.chamadaAberta === ctrl) this.chamadaAberta = null;
    if (ok === null) return; // fechado de fora: a chamada já não vale
    if (this.estado?.chamada?.n === c.n) this.cliente.responderChamada(ok);
  }

  /** Contagem regressiva da chamada (na fila e no aviso), a cada 100 ms. */
  atualizarContagens() {
    const c = this.estado?.chamada;
    if (!c) return;
    const ms = restanteChamada(c);
    const s = String(Math.ceil(ms / 1000));
    for (const el of document.querySelectorAll(".contagem-chamada")) if (el.textContent !== s) el.textContent = s;
    for (const el of document.querySelectorAll(".chamada-barra i")) {
      el.style.transform = `scaleX(${Math.max(0, ms / (c.prazoMs || 1))})`;
      el.classList.toggle("urgente", ms < 5000);
    }
  }

  /* ------------------------------------------------------------ botões e saída */

  ligarBotoes() {
    const on = (id, fn) => { $(id, this.tela).onclick = fn; };
    on("#btn-empate", () => { tocar("pop"); this.cliente.proporEmpate(); toast("Empate proposto", "info", 1800); });
    on("#btn-desistir", async () => {
      const ok = await abrirModal({
        titulo: "Desistir?",
        conteudo: "<p>Você vai entregar a partida.</p>",
        botoes: [{ texto: "Continuar jogando", valor: false, classe: "secundario" }, { texto: "Desistir", valor: true, classe: "perigo" }],
      });
      if (ok) this.cliente.desistir();
    });
    on("#btn-revanche", () => { tocar("pop"); this.cliente.pedirRevanche(); });
    on("#btn-regras", () => (this.regras.clashing ? abrirRegrasClashing() : this.regras.bombing ? abrirRegrasBombing() : this.regras.gigante ? abrirRegrasGigante() : this.regras.nevoa ? abrirRegrasNevoa() : this.regras.cartas ? abrirRegrasAleatorio() : this.regras.duelo ? abrirRegrasTPS() : abrirRegras()));
    on("#btn-levantar", () => { tocar("pop"); this.cliente.levantar(); });
    on("#btn-fila", () => {
      tocar("pop");
      if (this.cliente.minhaPosicaoFila) this.cliente.sairFila();
      else this.cliente.entrarFila();
    });
    on("#btn-girar", () => {
      this.orientacao = this.tabuleiro.orientacao === "brancas" ? "pretas" : "brancas";
      this.tabuleiro.definirOrientacao(this.orientacao);
      this.painel.definirOrientacao(this.orientacao);
    });
    on("#btn-copiar-codigo", async () => {
      // No app Android o endereço é interno (https://localhost): copia só o código.
      const noApp = globalThis.Capacitor?.isNativePlatform?.();
      const link = noApp ? this.estado.salaId : `${location.origin}${location.pathname}?sala=${this.estado.salaId}`;
      try { await navigator.clipboard.writeText(link); toast(noApp ? `Código copiado: ${this.estado.salaId}` : `Link copiado! Código: ${this.estado.salaId}`, "sucesso"); }
      catch { toast(`Código da sala: ${this.estado.salaId}`, "info", 6000); }
    });
    on("#btn-sair", async () => {
      const emJogo = Boolean(this.cliente.minhaCor && this.partida && !this.partida.resultado);
      if (this.ranqueada && !emJogo) { this.sair(); return; }
      const ok = await abrirModal({
        titulo: this.ranqueada ? "Sair da ranqueada?" : this.host ? "Encerrar a sala?" : "Sair da sala?",
        conteudo: this.ranqueada ? "<p>Sair no meio é <strong>derrota</strong>: você perde os troféus da partida.</p>" : this.host
          ? "<p>Você é o host: sair <strong>encerra a sala para todos</strong>. (A migração automática de host chega na Etapa 4.)</p>"
          : `<p>Se estiver jogando, você perde a partida por abandono${this.estado?.aposta && this.cliente.minhaCor && this.partida && !this.partida.resultado && !partidaCurta(this.partida.lances?.length || 0, "abandono") ? " <strong>e as fichas apostadas</strong>" : ""}.</p>`,
        botoes: [{ texto: "Ficar", valor: false, classe: "secundario" }, { texto: this.host ? "Encerrar" : "Sair", valor: true, classe: "perigo" }],
      });
      if (ok) this.sair();
    });
  }

  avisoSaida = (e) => { e.preventDefault(); e.returnValue = ""; };

  async conexaoPerdida() {
    if (this.fechada) return;
    // Ranqueada já decidida: o outro saiu depois do fim, nada a avisar (a janela do resultado segue aberta).
    if (this.ranqueada && this.partida?.resultado) return;
    this.resolverApostaAoSair();
    this.parar();
    await abrirModal({
      titulo: "Conexão perdida",
      conteudo: "<p>A conexão com o host caiu ou a sala foi encerrada.</p><p class='fim-motivo'>(Reconexão e migração automática de host chegam na Etapa 4.)</p>",
      botoes: [{ texto: this.ranqueada ? "Voltar" : "Voltar ao lobby", valor: true, classe: "primario" }],
      fechavel: false,
    });
    this.aoSair?.();
  }

  /** Super Aleatório: vira a carta na tela e só então mostra o efeito no tabuleiro. */
  async mostrarCarta(carta) {
    const token = (this.tokenCarta = (this.tokenCarta || 0) + 1);
    this.revelando = true;
    this.cartaVista = carta.n;
    await new Promise((r) => setTimeout(r, CONFIG.ANIMACAO_MS + 150));
    if (token !== this.tokenCarta || this.fechada) return;
    await revelarCarta(carta);
    if (token !== this.tokenCarta || this.fechada) return;
    this.revelando = false;
    this.tabuleiro.render(this.regras.pecas(this.estadoRegras())); // o estado de agora (pode ter chegado lance novo)
    this.desenharTabuleiro();
  }

  parar() {
    this.fechada = true;
    this.tokenCarta = (this.tokenCarta || 0) + 1;
    fecharCartas();
    this.pararSaldo?.();
    this.chamadaAberta?.abort();
    this.janelaConfronto?.abort();
    this.batalha.destruir();
    this.tiroteio?.destruir();
    this.tiroteio = null;
    this.chat.destruir();
    this.barra.mostrar(false);
    this.tokenClash++;
    this.mao.mostrar(false);
    pararMusicaTabuleiro();
    this.fecharJanelaFim();
    this.menu.fechar({ silencioso: true });
    clearInterval(this.relogioTimer);
    window.removeEventListener("beforeunload", this.avisoSaida);
    document.getElementById("conexao").hidden = true;
    delete this.tela.dataset.modo;
    for (const id of ["#btn-revanche", "#btn-levantar"]) $(id, this.tela).hidden = true;
    for (const id of ["#btn-empate", "#btn-desistir", "#btn-girar"]) $(id, this.tela).hidden = false;
  }

  /**
   * Saindo (ou caindo) no meio de uma partida com aposta: o host dá abandono.
   * Se ainda era curta, ela é anulada para os dois → devolve as minhas fichas;
   * senão as fichas ficam no pote do adversário.
   */
  resolverApostaAoSair() {
    const e = this.estado, p = this.partida;
    if (!e?.aposta || !p || p.resultado) return;
    const eu = this.cliente.meuId;
    if (e.aposta.brancas !== eu && e.aposta.pretas !== eu) return;
    resolverAposta(chaveAposta(e), "derrota", "abandono", p.lances?.length || 0);
  }

  /** Ranqueada: sair no meio da partida conta como derrota (o host também dá abandono). */
  ranqueadaAoSair() {
    const p = this.partida, minha = this.cliente.minhaCor;
    if (!this.ranqueada || !p || p.resultado || !minha) return;
    this.pagarRanqueada(p, { tipo: "abandono", vencedor: corOposta(minha) }, minha);
  }

  async sair() {
    this.ranqueadaAoSair();
    this.resolverApostaAoSair();
    this.parar();
    this.cliente.sair();
    if (this.host) await this.host.encerrar();
    this.aoSair?.({ procurar: Boolean(this.procurarDeNovo) });
  }
}

/** Hash curto de um texto (identifica a partida sem guardar o estado inteiro). */
function hashTexto(t) {
  let h = 2166136261;
  for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}
