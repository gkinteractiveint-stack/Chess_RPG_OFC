/**
 * hostSala.js — A AUTORIDADE da sala. Roda no navegador de quem criou a sala.
 *
 * Responsabilidades:
 *  • aceitar conexões (P2P e relay) e identificar cada participante pelo hello;
 *  • validar TODA intenção (jogada, sentar, desistir...) — o cliente só pede;
 *  • rodar o MotorPartida (regras + relógio) e decidir o fim de jogo;
 *  • publicar o estado: estadoCompleto para quem chega, estadoDelta para todos;
 *  • manter o resumo da sala no lobby (contagens + ultimoSinal a cada ~10 s).
 *
 * O próprio host também é um participante: ele conversa consigo mesmo por um
 * transporte loopback (criarParLocal), então a tela dele é a de um cliente comum.
 *
 * Etapa 2: mesa (2 assentos) + espectadores + revanche.
 * Etapa 3: fila, chamada com confirmação ("Sua vez! Sentar?") e giro da mesa.
 * Etapa 4 trará heartbeat/reconexão/migração.
 *
 * ─── Como a fila funciona ────────────────────────────────────────────────
 *  • Só o host mexe na fila; os outros só PEDEM (entrarFila / sairFila).
 *  • Assento vago + gente na fila → o 1º da fila é CHAMADO e tem
 *    CONFIG.TEMPO_ACEITAR_ASSENTO segundos para aceitar. Recusou ou o tempo
 *    acabou → vai assistir e o próximo é chamado. Uma chamada por vez.
 *  • Com gente na fila ninguém "fura" sentando direto, e não há revanche:
 *    ao fim da partida (após CONFIG.ATRASO_ROTACAO_MS) a mesa GIRA:
 *      vencedorFica → sai quem perdeu; no empate, sai quem está sentado há mais tempo;
 *      doisSaem     → saem os dois.
 *    Quem sai vai para o FIM da fila (se houver vaga; senão, vira espectador).
 *    Quem fica troca de cor: as cores alternam a cada partida.
 *  • Fila vazia → nada gira: a mesma dupla pode pedir revanche.
 */
import { CONFIG } from "../config.js";
import { MSG, limparTexto } from "../rede/protocolo.js";
import { criarParLocal } from "../rede/transporte.js";
import { EscutaHost } from "../rede/conexao.js";
import { MotorPartida, textoResultado } from "../jogo/motorPartida.js";
import { restante } from "../jogo/relogio.js";
import { corOposta } from "../regras/interface.js";
import { listarVariantes } from "../regras/index.js";
import { DueloSala } from "./dueloSala.js";
import { BotMesa } from "./botsMesa.js";
import { criarEstadoSala, calcularSucessao, corDe, diffCampos, nomeDe } from "./estadoSala.js";

const NOME_COR = { brancas: "brancas", pretas: "pretas" };
import { publicarResumo, removerSala } from "../lobby/lobby.js";

export class HostSala {
  /**
   * @param {object} o
   * @param {object} o.banco
   * @param {string} o.salaId   código já reservado (lobby.reservarSala)
   * @param {object} o.config   { nome, variante, tempo, privada, vagasFila, permiteEspectadores, rotacao }
   * @param {string} o.meuId
   * @param {string} o.meuNome
   * @param {number} o.criadaEm
   * @param {object} [o.bot]    mesa com bot: uma entrada de mesasAgora() (botsMesa.js)
   * @param {{soRelay?: boolean, timeoutP2P?: number}} [o.rede]  ajustes da conexão (ranqueada)
   */
  constructor({ banco, salaId, config, meuId, meuNome, criadaEm, bot = null, rede = {} }) {
    this.rede = rede;
    this.banco = banco;
    this.salaId = salaId;
    this.meuId = meuId;
    this.meuNome = meuNome;
    this.criadaEm = criadaEm || banco.agora();
    // Aposta em fichas 🪙 (0 = sala sem aposta). Valor por jogador.
    config.aposta = Math.max(0, Math.min(CONFIG.APOSTA_MAXIMA, Math.floor(Number(config.aposta) || 0)));
    // Variante que não tem modo online: usa a padrão.
    const variante = listarVariantes().find((v) => v.id === config.variante);
    if (!variante || (variante.modos && !variante.modos.includes("online"))) config.variante = CONFIG.VARIANTE_PADRAO;
    this.estado = criarEstadoSala({ salaId, config, hostId: meuId });
    this.seqAposta = 0;
    this.conexoes = new Map();     // id → Transporte
    this.motor = null;             // MotorPartida da partida atual
    this.mesaDaPartida = null;     // quem estava sentado quando a partida começou
    this.publicado = null;         // último estado enviado (para calcular deltas)
    this.timers = [];
    this.ultimoResumo = "";
    // Fila (Etapa 3)
    this.sentadoEm = new Map();    // id → nº de ordem de quando sentou (empate no vencedorFica)
    this.seqSentar = 0;
    this.seqChamada = 0;
    this.prazoChamada = 0;         // Date.now() em que a chamada expira
    this.chamadaTimer = null;
    this.rotacaoTimer = null;
    this.rotacaoPendente = false;  // fim de partida: esperando para girar a mesa
    this.fimTratadoDe = null;      // motor cujo fim já agendou o giro
    // Chat e torcida: anti-spam por pessoa
    this.chatEm = new Map();       // id → Date.now() da última mensagem
    this.torcidaEm = new Map();    // id → Date.now() da última torcida
    // Mesa com bot: ele segura a mesa até aparecer gente de verdade na fila
    if (bot) config.botMesa = bot.slot;
    this.bot = bot ? new BotMesa({ host: this, perfil: bot }) : null;
  }

  get aposta() { return this.estado.config.aposta || 0; }

  /** Ranqueada: { jogadores: { id: { nome, trofeus, seq, cor } } } — só esses dois jogam aqui. */
  get ranqueada() { return this.estado.config.ranqueada || null; }

  /** Sala com aposta: só senta quem tem as fichas (o que o aparelho dela declarou). */
  temFichas(id) {
    return !this.aposta || (this.estado.participantes[id]?.moedas ?? 0) >= this.aposta;
  }

  avisoFichas(id) {
    const tem = this.estado.participantes[id]?.moedas ?? 0;
    this.enviar(id, { tipo: MSG.AVISO, texto: `Esta sala aposta 🪙 ${this.aposta} fichas: você tem ${tem}`, nivel: "erro" });
  }

  /** Antes de começar: quem ficou sem fichas (perdeu a anterior) levanta da mesa. */
  conferirFichasMesa() {
    const e = this.estado;
    let ok = true;
    for (const cor of ["brancas", "pretas"]) {
      const id = e.mesa[cor];
      if (!id || this.temFichas(id)) continue;
      ok = false;
      e.mesa[cor] = null;
      e.revanche = [];
      this.sentadoEm.delete(id);
      this.paraEspectadores(id);
      this.avisar(`🪙 ${nomeDe(e, id)} não tem fichas para a aposta (${this.aposta}) e saiu da mesa`, "alerta");
    }
    return ok;
  }

  get vagasFila() { return Math.max(1, Number(this.estado.config.vagasFila) || CONFIG.VAGAS_FILA); }

  /** Liga tudo. Devolve o transporte do lado CLIENTE para a tela do host. */
  async iniciar() {
    this.escuta = new EscutaHost({
      banco: this.banco,
      salaId: this.salaId,
      aoConectar: (t, meta) => this.novaConexao(t, meta),
      ...this.rede,
    });
    this.hostPeerId = await this.escuta.iniciar();
    // Etapa 2: se o host fechar a aba, a sala some do lobby. (Etapa 4 troca isso pela migração.)
    await this.banco.aoDesconectar(`rooms/${this.salaId}`, { acao: "remover" });
    await this.banco.aoDesconectar(`lobby/${this.salaId}`, { acao: "remover" });
    await this.atualizarLobby(true);

    const [ladoHost, ladoCliente] = criarParLocal();
    this.novaConexao(ladoHost, { id: this.meuId });
    this.bot?.sentar(); // o bot já está à mesa esperando quem criou a sala

    this.timers.push(setInterval(() => this.verificarRelogio(), 250));
    this.timers.push(setInterval(() => this.atualizarLobby(true), CONFIG.SINAL_LOBBY_MS));
    return ladoCliente;
  }

  /* ================================================================ conexões */

  novaConexao(t, meta) {
    t.on("mensagem", (m) => this.tratar(t, m));
    t.on("fechar", () => this.aoFechar(t));
    t.idDeclarado = meta?.id;
  }

  enviar(id, msg) { this.conexoes.get(id)?.enviar(msg); }

  transmitir(msg) {
    for (const t of this.conexoes.values()) t.enviar(msg);
  }

  /** grupo: avisos do mesmo grupo se substituem na tela (ex.: "sala" = entrou/sentou/começou). */
  avisar(texto, nivel = "info", grupo = undefined) { this.transmitir({ tipo: MSG.AVISO, texto, nivel, grupo }); }

  aoFechar(t) {
    const id = t.idParticipante;
    if (!id || this.conexoes.get(id) !== t) return; // conexão antiga já substituída
    this.conexoes.delete(id);
    const e = this.estado;
    const nome = nomeDe(e, id);
    const cor = corDe(e, id);
    if (e.chamada?.id === id) this.cancelarChamada();
    e.fila = e.fila.filter((x) => x !== id);
    this.sentadoEm.delete(id);
    if (cor) {
      // Etapa 2: jogador que cai durante a partida perde por abandono.
      // (Etapa 4: 60 s de tolerância para reconectar.)
      if (this.partidaEmAndamento()) {
        this.motor.abandono(cor);
        this.avisar(`${nome} saiu — ${textoResultado(this.motor.resultado)}`, "alerta");
      } else {
        this.avisar(`${nome} saiu da mesa`, "alerta");
      }
      e.mesa[cor] = null;
      e.revanche = [];
      e.propostaEmpate = null;
    } else {
      this.avisar(`${nome} saiu da sala`, "info", "sala");
    }
    e.espectadores = e.espectadores.filter((x) => x !== id);
    delete e.participantes[id];
    this.chamarProximo(); // abriu assento (ou o chamado sumiu): próximo da fila
    this.publicar();
  }

  /* ================================================================ mensagens */

  tratar(t, m) {
    if (!m || typeof m.tipo !== "string") return;
    if (m.tipo === MSG.HELLO) return this.aoHello(t, m);
    const id = t.idParticipante;
    if (!id) return; // ninguém fala nada antes do hello
    const e = this.estado;
    const cor = corDe(e, id);

    switch (m.tipo) {
      case MSG.PING:
        t.enviar({ tipo: MSG.PONG, t: m.t });
        break;

      case MSG.PEDIR_ESTADO:
        t.enviar({ tipo: MSG.ESTADO_COMPLETO, estado: this.publicado || this.montarEstado() });
        break;

      case MSG.SALDO: {
        const p = e.participantes[id];
        const moedas = Math.max(0, Math.floor(Number(m.moedas) || 0));
        if (!p || p.moedas === moedas) return;
        p.moedas = moedas;
        if (this.aposta) this.publicar(); // sala sem aposta não precisa mostrar
        break;
      }

      case MSG.SENTAR: {
        if (cor) return; // já está sentado
        if (this.ranqueada) {
          // Ranqueada: cada um no assento que a busca sorteou; mais ninguém senta.
          const meu = this.ranqueada.jogadores?.[id]?.cor;
          if (!meu || e.mesa[meu]) return;
          this.sentar(id, meu);
          this.talvezIniciarPartida();
          this.publicar();
          break;
        }
        if (!this.temFichas(id)) { this.avisoFichas(id); return; }
        if (e.chamada?.id === id) { this.aceitarChamada(id); this.publicar(); break; } // = aceitar a chamada
        // Com gente esperando, a vez é da fila: ninguém fura.
        if (e.fila.length || e.chamada) {
          t.enviar({ tipo: MSG.AVISO, texto: "Tem gente na fila — entre na fila para jogar", nivel: "alerta" });
          return;
        }
        const pedida = m.cor === "brancas" || m.cor === "pretas" ? m.cor : null;
        const livre = pedida && !e.mesa[pedida] ? pedida : this.assentoLivre();
        if (!livre) { t.enviar({ tipo: MSG.AVISO, texto: "Não há assento livre", nivel: "erro" }); return; }
        this.sentar(id, livre);
        this.talvezIniciarPartida();
        this.publicar();
        break;
      }

      case MSG.LEVANTAR:
        if (!cor || this.partidaEmAndamento() || this.ranqueada) return;
        e.mesa[cor] = null;
        e.revanche = [];
        this.sentadoEm.delete(id);
        this.paraEspectadores(id);
        this.chamarProximo();
        this.publicar();
        break;

      case MSG.ENTRAR_FILA: {
        if (cor || e.fila.includes(id) || this.ranqueada) return;
        if (!this.temFichas(id)) { this.avisoFichas(id); return; }
        // Assento livre e ninguém esperando: fila de um só não faz sentido — senta direto.
        const livre = this.assentoLivre();
        if (livre && !e.fila.length && !e.chamada) {
          this.sentar(id, livre);
          this.talvezIniciarPartida();
          this.publicar();
          break;
        }
        if (e.fila.length >= this.vagasFila) {
          t.enviar({ tipo: MSG.AVISO, texto: `A fila está cheia (${this.vagasFila}/${this.vagasFila})`, nivel: "erro" });
          return;
        }
        e.espectadores = e.espectadores.filter((x) => x !== id);
        e.fila.push(id);
        this.avisar(`${nomeDe(e, id)} entrou na fila (#${e.fila.length})`, "info", "sala");
        // A partida já tinha acabado e a dupla ficou na mesa (fila estava vazia):
        // agora que tem gente esperando, a mesa gira.
        if (this.motor?.resultado && !this.rotacaoPendente && !this.assentoLivre()) this.agendarRotacao();
        this.chamarProximo();
        this.publicar();
        break;
      }

      case MSG.SAIR_FILA:
        if (!e.fila.includes(id)) return;
        if (e.chamada?.id === id) this.cancelarChamada();
        this.paraEspectadores(id);
        this.avisar(`${nomeDe(e, id)} saiu da fila`, "info", "sala");
        this.chamarProximo();
        this.publicar();
        break;

      case MSG.ACEITAR_ASSENTO:
        if (e.chamada?.id !== id) return; // chamada expirou ou era de outra pessoa
        if (m.aceito) this.aceitarChamada(id);
        else this.recusarChamada(id, "recusou");
        this.publicar();
        break;

      case MSG.JOGADA: {
        if (!cor || !this.motor) {
          t.enviar({ tipo: MSG.JOGADA_REJEITADA, motivo: "Você não está jogando", versao: e.versao });
          return;
        }
        const r = this.motor.jogar(m.jogada, cor, Date.now());
        if (!r.ok) {
          t.enviar({ tipo: MSG.JOGADA_REJEITADA, motivo: r.erro, versao: e.versao });
          return;
        }
        e.propostaEmpate = null;
        this.publicar();
        break;
      }

      case MSG.RESPONDER: {
        // Xadrez RPG: decisão de confronto ou ação na batalha (o motor valida a vez).
        if (!cor || !this.partidaEmAndamento()) return;
        const r = this.motor.responder(m.resposta, cor, Date.now());
        if (!r.ok) { t.enviar({ tipo: MSG.AVISO, texto: r.erro, nivel: "erro" }); return; }
        this.publicar();
        break;
      }

      case MSG.TT:
        // Chess TPS: tiroteio ao vivo — o juiz do duelo valida e repassa ao adversário.
        if (cor && this.duelo && this.partidaEmAndamento()) this.duelo.tratar(cor, m);
        break;

      case MSG.DESISTIR:
        if (!cor || !this.partidaEmAndamento()) return;
        this.motor.desistir(cor);
        this.avisar(`${nomeDe(e, id)} desistiu`, "alerta");
        this.publicar();
        break;

      case MSG.PROPOR_EMPATE:
        if (!cor || !this.partidaEmAndamento()) return;
        if (e.propostaEmpate === corOposta(cor)) {
          this.motor.empatarPorAcordo(); // os dois propuseram = acordo
        } else {
          e.propostaEmpate = cor;
        }
        this.publicar();
        break;

      case MSG.RESPONDER_EMPATE:
        if (!cor || e.propostaEmpate !== corOposta(cor) || !this.partidaEmAndamento()) return;
        if (m.aceito) this.motor.empatarPorAcordo();
        else this.avisar(`${nomeDe(e, id)} recusou o empate`, "alerta");
        e.propostaEmpate = null;
        this.publicar();
        break;

      case MSG.REVANCHE:
        if (!cor || !this.motor?.resultado) return;
        if (e.fila.length) {
          t.enviar({ tipo: MSG.AVISO, texto: "Tem gente na fila: a mesa vai girar 🔄", nivel: "alerta" });
          return;
        }
        this.pedirRevanche(id);
        break;

      case MSG.CHAT: {
        const texto = limparTexto(m.texto, CONFIG.CHAT_MAX);
        const agora = Date.now();
        if (!texto || agora - (this.chatEm.get(id) || 0) < CONFIG.CHAT_INTERVALO_MS) return;
        this.chatEm.set(id, agora);
        this.transmitir({ tipo: MSG.CHAT, de: id, nome: nomeDe(e, id), texto });
        break;
      }

      case MSG.TORCIDA: {
        // Só quem NÃO está jogando torce, e só com partida rolando; 1 vez a cada 30 s.
        const lado = m.cor === "brancas" || m.cor === "pretas" ? m.cor : null;
        if (cor || !lado || !this.partidaEmAndamento()) return;
        const agora = Date.now();
        const falta = (this.torcidaEm.get(id) || 0) + CONFIG.TORCIDA_INTERVALO_MS - agora;
        if (falta > 0) {
          t.enviar({ tipo: MSG.AVISO, texto: `Calma! Você pode torcer de novo em ${Math.ceil(falta / 1000)} s`, nivel: "alerta" });
          return;
        }
        this.torcidaEm.set(id, agora);
        this.transmitir({ tipo: MSG.TORCIDA, de: id, nome: nomeDe(e, id), cor: lado });
        break;
      }

      default:
        // Tipos das próximas etapas (fila, heartbeat...) chegam aqui e são ignorados.
        break;
    }
  }

  /** Pedido de revanche (de gente ou do bot): os dois pediram → nova partida, cores invertidas. */
  pedirRevanche(id) {
    const e = this.estado;
    if (this.ranqueada) return; // ranqueada é uma partida só: a próxima vem de outra busca
    if (!corDe(e, id) || !this.motor?.resultado || e.fila.length) return;
    if (!e.revanche.includes(id)) e.revanche.push(id);
    if (e.mesa.brancas && e.mesa.pretas && e.revanche.includes(e.mesa.brancas) && e.revanche.includes(e.mesa.pretas)) {
      if (!this.conferirFichasMesa()) { this.chamarProximo(); this.publicar(); return; }
      e.mesa = { brancas: e.mesa.pretas, pretas: e.mesa.brancas };
      this.iniciarPartida();
    } else {
      this.avisar(`${nomeDe(e, id)} quer revanche!`, "info");
    }
    this.publicar();
  }

  aoHello(t, m) {
    const id = limparTexto(m.id, 40);
    if (!id) return;
    const e = this.estado;
    const antiga = this.conexoes.get(id);
    if (antiga && antiga !== t) {
      antiga.idParticipante = null; // a mesma pessoa reconectou: vale a conexão nova
      antiga.fechar();
    }
    if (this.ranqueada && !this.ranqueada.jogadores?.[id]) {
      t.enviar({ tipo: MSG.RECUSADO, motivo: "Esta é uma partida ranqueada" });
      setTimeout(() => t.fechar(), 300);
      return;
    }
    const voltando = Boolean(corDe(e, id) || e.espectadores.includes(id) || e.fila.includes(id));
    // Sem espectadores, quem chega precisa de um lugar: assento livre ou vaga na fila.
    const semLugar = e.mesa.brancas && e.mesa.pretas && e.fila.length >= this.vagasFila;
    if (!voltando && !e.config.permiteEspectadores && semLugar) {
      t.enviar({ tipo: MSG.RECUSADO, motivo: "A sala está cheia (mesa e fila) e não aceita espectadores" });
      setTimeout(() => t.fechar(), 300);
      return;
    }
    t.idParticipante = id;
    this.conexoes.set(id, t);
    e.participantes[id] = { nome: limparTexto(m.nome) || "Anônimo", conectado: true, moedas: Math.max(0, Math.floor(Number(m.moedas) || 0)) };
    if (!voltando) {
      // Sala sem espectadores: quem chega vai direto para a fila.
      if (!e.config.permiteEspectadores && !this.ranqueada && e.fila.length < this.vagasFila) e.fila.push(id);
      else e.espectadores.push(id);
    }
    this.chamarProximo();
    this.publicar();
    t.enviar({ tipo: MSG.ESTADO_COMPLETO, estado: this.publicado });
    if (id !== this.meuId) this.avisar(`${e.participantes[id].nome} entrou na sala`, "info", "sala");
  }

  /* ================================================================ partida */

  partidaEmAndamento() { return Boolean(this.motor && !this.motor.resultado); }

  /* ================================================================ fila e mesa */

  assentoLivre() {
    const { mesa } = this.estado;
    return !mesa.brancas ? "brancas" : !mesa.pretas ? "pretas" : null;
  }

  /** Coloca id no assento (tirando-o da fila e dos espectadores). */
  sentar(id, cor) {
    const e = this.estado;
    e.mesa[cor] = id;
    e.fila = e.fila.filter((x) => x !== id);
    e.espectadores = e.espectadores.filter((x) => x !== id);
    this.sentadoEm.set(id, ++this.seqSentar);
    this.avisar(`${nomeDe(e, id)} sentou de ${NOME_COR[cor]}`, "sucesso", "sala");
  }

  paraEspectadores(id) {
    const e = this.estado;
    e.fila = e.fila.filter((x) => x !== id);
    if (!e.espectadores.includes(id) && e.participantes[id]) e.espectadores.push(id);
  }

  /**
   * Se há assento vago e gente na fila, chama o 1º da fila ("Sua vez! Sentar?").
   * Não chama durante a pausa de fim de partida: quem decide quem sai é o giro.
   */
  chamarProximo() {
    const e = this.estado;
    if (e.chamada || this.rotacaoPendente || this.encerrada || this.ranqueada) return; // ranqueada: sem fila
    // Partida acabou mas o fim ainda não foi processado (ex.: abandono): o giro decide primeiro.
    if (this.motor?.resultado && this.fimTratadoDe !== this.motor) return;
    const cor = this.assentoLivre();
    if (!cor) return;
    e.fila = e.fila.filter((x) => this.conexoes.has(x)); // quem caiu não é chamado
    const id = e.fila[0];
    if (!id) return;
    const prazoMs = CONFIG.TEMPO_ACEITAR_ASSENTO * 1000;
    this.prazoChamada = Date.now() + prazoMs;
    e.chamada = { id, cor, n: ++this.seqChamada, prazoMs, restanteMs: prazoMs };
    clearTimeout(this.chamadaTimer);
    this.chamadaTimer = setTimeout(() => {
      if (e.chamada?.id !== id) return;
      this.recusarChamada(id, "tempo");
      this.publicar();
    }, prazoMs);
    this.enviar(id, { tipo: MSG.CHAMADA, prazoMs, cor });
  }

  cancelarChamada() {
    clearTimeout(this.chamadaTimer);
    this.chamadaTimer = null;
    this.estado.chamada = null;
  }

  aceitarChamada(id) {
    const e = this.estado;
    if (!this.temFichas(id)) { this.recusarChamada(id, "fichas"); return; }
    const pedida = e.chamada?.cor;
    this.cancelarChamada();
    const cor = pedida && !e.mesa[pedida] ? pedida : this.assentoLivre();
    if (!cor) return; // alguém ocupou antes (não deveria acontecer): continua na fila
    this.sentar(id, cor);
    this.chamarProximo();          // ainda sobrou assento? chama o seguinte
    this.talvezIniciarPartida();
  }

  /** Recusou ou deixou o tempo acabar: sai da fila (vai assistir) e chama o próximo. */
  recusarChamada(id, motivo) {
    const e = this.estado;
    this.cancelarChamada();
    this.paraEspectadores(id);
    const texto = motivo === "tempo" ? `${nomeDe(e, id)} não respondeu a tempo ⏳`
      : motivo === "fichas" ? `🪙 ${nomeDe(e, id)} não tem fichas para a aposta e passou a vez`
      : `${nomeDe(e, id)} passou a vez`;
    this.avisar(texto, "alerta");
    this.chamarProximo();
  }

  /** Fim de partida detectado (qualquer motivo): agenda o giro da mesa. */
  agendarRotacao() {
    const motor = this.motor;
    this.rotacaoPendente = true;
    clearTimeout(this.rotacaoTimer);
    this.rotacaoTimer = setTimeout(() => {
      this.rotacaoPendente = false;
      if (this.motor !== motor || this.encerrada) return; // já começou outra (revanche)
      this.girarMesa();
      this.chamarProximo();
      this.publicar();
    }, CONFIG.ATRASO_ROTACAO_MS);
  }

  /** Aplica a regra de rotação (CONFIG.ROTACAO / config.rotacao da sala). */
  girarMesa() {
    const e = this.estado;
    const m = this.mesaDaPartida;
    const res = this.motor?.resultado;
    if (!m || !res) return;
    if (!e.fila.some((x) => this.conexoes.has(x))) return; // ninguém esperando: nada gira

    let saem;
    if (this.bot?.cor) {
      // Mesa com bot: quem sai é sempre o bot (ganhando ou perdendo) — a vez é de gente.
      this.bot.darLugar();
      saem = [];
    } else if (e.config.rotacao === "doisSaem") {
      // Saem os dois; o vencedor entra na fila primeiro (volta antes).
      saem = res.vencedor ? [m[res.vencedor], m[corOposta(res.vencedor)]] : [m.brancas, m.pretas];
    } else if (res.vencedor) {
      saem = [m[corOposta(res.vencedor)]]; // vencedor fica
    } else {
      // Empate no "vencedor fica": sai quem está sentado há mais tempo.
      const ordem = [m.brancas, m.pretas].sort((a, b) => (this.sentadoEm.get(a) ?? 0) - (this.sentadoEm.get(b) ?? 0));
      saem = [ordem[0]];
    }
    // Só quem ainda está na mesa (quem abandonou já saiu).
    saem = saem.filter((id) => id && corDe(e, id));
    for (const id of saem) {
      e.mesa[corDe(e, id)] = null;
      this.sentadoEm.delete(id);
      if (e.fila.length < this.vagasFila && this.conexoes.has(id)) {
        e.espectadores = e.espectadores.filter((x) => x !== id);
        e.fila.push(id);
        this.avisar(`🔄 ${nomeDe(e, id)} saiu da mesa e foi para o fim da fila (#${e.fila.length})`, "info");
      } else {
        this.paraEspectadores(id);
        this.avisar(`🔄 ${nomeDe(e, id)} saiu da mesa`, "info");
      }
    }
    // Cores alternam: quem fica troca de lado.
    for (const cor of ["brancas", "pretas"]) {
      const id = e.mesa[cor];
      if (id && !e.mesa[corOposta(cor)]) {
        e.mesa[cor] = null;
        e.mesa[corOposta(cor)] = id;
        break;
      }
    }
    e.revanche = [];
    e.propostaEmpate = null;
  }

  /** Começa quando os dois assentos estão ocupados e não há partida (ou a última acabou e a mesa mudou). */
  talvezIniciarPartida() {
    const { brancas, pretas } = this.estado.mesa;
    if (!brancas || !pretas || this.partidaEmAndamento()) return;
    const mesmaMesa = this.mesaDaPartida && this.mesaDaPartida.brancas === brancas && this.mesaDaPartida.pretas === pretas;
    if (this.motor && mesmaMesa) return; // mesma dupla: espera a revanche
    if (!this.conferirFichasMesa()) { this.chamarProximo(); return; }
    this.iniciarPartida();
  }

  iniciarPartida() {
    const e = this.estado;
    this.motor = new MotorPartida({ regrasId: e.config.variante, tempo: e.config.tempo });
    this.mesaDaPartida = { ...e.mesa };
    e.revanche = [];
    e.propostaEmpate = null;
    // Aposta: cada aparelho tira as fichas da carteira ao ver esta partida começar.
    e.aposta = this.aposta ? { valor: this.aposta, n: ++this.seqAposta, brancas: e.mesa.brancas, pretas: e.mesa.pretas } : null;
    // Um aviso só (substitui "entrou"/"sentou" na tela), com o pote junto se tiver aposta.
    const pote = e.aposta ? ` · 🎰 pote de ${e.aposta.valor * 2} 🪙` : "";
    this.avisar(`Partida começou: ${nomeDe(e, e.mesa.brancas)} × ${nomeDe(e, e.mesa.pretas)}${pote}`, "sucesso", "sala");
  }

  verificarRelogio() {
    if (!this.partidaEmAndamento()) return;
    if (this.motor.verificarTempo(Date.now())) this.publicar();
  }

  /** Partida serializada com o relógio em "ms restantes agora" (ver estadoSala.js). */
  snapshotPartida() {
    if (!this.motor) return null;
    const s = this.motor.serializar();
    const agora = Date.now();
    s.relogio = {
      ...s.relogio,
      brancas: restante(s.relogio, "brancas", agora),
      pretas: restante(s.relogio, "pretas", agora),
      marco: 0,
    };
    return s;
  }

  /* ================================================================ publicação */

  montarEstado() {
    const e = this.estado;
    e.partida = this.snapshotPartida();
    if (e.chamada) e.chamada.restanteMs = Math.max(0, this.prazoChamada - Date.now());
    e.ordemSucessao = calcularSucessao(e);
    return JSON.parse(JSON.stringify(e));
  }

  /** Incrementa a versão e manda só o que mudou. */
  publicar() {
    // Qualquer caminho que termine a partida (mate, tempo, desistência, abandono,
    // empate...) passa por aqui: é o ponto único para agendar o giro da mesa.
    if (this.motor?.resultado && this.fimTratadoDe !== this.motor) {
      this.fimTratadoDe = this.motor;
      this.agendarRotacao();
    }
    const anterior = this.publicado;
    const novo = this.montarEstado();
    const campos = diffCampos(anterior, novo);
    if (anterior && !Object.keys(campos).length) { this.bot?.aoPublicar(); return; } // o bot reavalia (ex.: giro sem mudança)
    novo.versao = (anterior?.versao || 0) + 1;
    this.estado.versao = novo.versao;
    this.publicado = novo;
    if (anterior) this.transmitir({ tipo: MSG.ESTADO_DELTA, versao: novo.versao, base: anterior.versao, campos });
    this.atualizarLobby(false);
    this.vigiarPendencia();
    this.bot?.aoPublicar();
  }

  /**
   * Xadrez RPG: se quem precisa responder (confronto / ação na batalha) some ou
   * enrola, o host decide por ele depois do prazo — a partida nunca trava.
   * O prazo ganha uns segundos extras porque as telas ainda estão animando.
   */
  vigiarPendencia() {
    const m = this.motor;
    const p = m && !m.resultado ? m.pendencia : null;
    this.vigiarDuelo(p);
    if (p?.tipo === "duelo") { this.chavePendencia = null; clearTimeout(this.pendenciaTimer); return; }
    const chave = p ? `${m.lances.length}|${p.tipo}|${p.tipo === "batalha" ? `${p.batalha.id}:${p.batalha.log.length}` : p.de + p.para}` : null;
    if (chave === this.chavePendencia) return;
    this.chavePendencia = chave;
    clearTimeout(this.pendenciaTimer);
    if (!p) return;
    const seg = p.tipo === "batalha" ? CONFIG.RPG_TEMPO_ACAO : CONFIG.RPG_TEMPO_DECISAO;
    const folga = p.tipo === "batalha" ? (p.batalha.log.length ? 4000 : 6000) : 1000;
    this.pendenciaTimer = setTimeout(() => {
      const atual = this.motor === m && !m.resultado ? m.pendencia : null;
      if (!atual) return;
      const resp = atual.tipo === "confronto" ? { confrontar: false } : m.regras.respostaBot(m.estado, atual.cor);
      if (m.responder(resp, atual.cor, Date.now()).ok) {
        this.avisar(`⏱ ${nomeDe(this.estado, this.estado.mesa[atual.cor])} demorou: jogada automática`, "alerta");
        this.publicar();
      }
    }, seg * 1000 + folga);
  }

  /** Chess TPS: abre o juiz do tiroteio quando o duelo começa e fecha quando ele sai do estado. */
  vigiarDuelo(p) {
    const d = p?.tipo === "duelo" ? p.d : null;
    if (this.duelo && this.duelo.id === d?.id && this.duelo.motor === this.motor) return;
    this.duelo?.destruir();
    this.duelo = null;
    if (!d) return;
    const m = this.motor;
    const botCor = this.bot?.cor;
    const duelo = new DueloSala({
      duelo: d,
      // contra o bot, o tiroteio roda na tela do humano e só o resultado vem pela rede
      bot: botCor && (d.a.cor === botCor || d.b.cor === botCor) ? botCor : null,
      enviar: (cor, msg) => { const id = this.estado.mesa[cor]; if (id) this.enviar(id, { tipo: MSG.TT, ...msg }); },
      resolver: (resp) => {
        if (this.motor !== m || m.resultado) return;
        const atual = m.pendencia;
        if (atual?.tipo !== "duelo" || atual.d.id !== d.id) return;
        if (m.responder(resp, atual.cor, Date.now()).ok) this.publicar();
      },
    });
    duelo.motor = m;
    this.duelo = duelo;
  }

  resumo() {
    const e = this.estado;
    return {
      nome: e.config.nome,
      hostName: this.meuNome,
      hostPeerId: this.hostPeerId || "",
      variante: e.config.variante,
      tempo: e.config.tempo,
      privada: Boolean(e.config.privada),
      status: this.partidaEmAndamento() ? "jogando" : "aguardando",
      jogadores: (e.mesa.brancas ? 1 : 0) + (e.mesa.pretas ? 1 : 0),
      fila: e.fila.length,
      vagasFila: e.config.vagasFila,
      espectadores: e.espectadores.length,
      permiteEspectadores: Boolean(e.config.permiteEspectadores),
      aposta: this.aposta,
      criadaEm: this.criadaEm,
      bot: e.config.botMesa || null,
    };
  }

  /** Atualiza o lobby se algo mudou (ou sempre, quando é o "sinal de vida" periódico). */
  async atualizarLobby(sinal) {
    if (this.encerrada) return;
    const r = this.resumo();
    const json = JSON.stringify(r);
    if (!sinal && json === this.ultimoResumo) return;
    this.ultimoResumo = json;
    try {
      await publicarResumo(this.banco, this.salaId, { ...r, ultimoSinal: this.banco.agora() });
    } catch (e) {
      console.warn("[host] falha ao atualizar lobby", e);
    }
  }

  async encerrar() {
    // Fechar a sala no meio de uma partida: se o host está jogando, é abandono
    // dele (o adversário vence e leva o pote); se só assistia, a partida é
    // cancelada e as apostas voltam para os dois.
    if (this.partidaEmAndamento()) {
      const cor = corDe(this.estado, this.meuId);
      if (cor) this.motor.abandono(cor);
      else this.motor.encerrar({ tipo: "cancelada", vencedor: null }, Date.now());
      this.publicar();
      await new Promise((r) => setTimeout(r, 400)); // dá tempo do resultado chegar a todos
    }
    this.encerrada = true;
    this.bot?.destruir();
    this.timers.forEach(clearInterval);
    clearTimeout(this.chamadaTimer);
    clearTimeout(this.rotacaoTimer);
    clearTimeout(this.pendenciaTimer);
    this.duelo?.destruir();
    this.transmitir({ tipo: MSG.AVISO, texto: "O host encerrou a sala", nivel: "alerta" });
    await new Promise((r) => setTimeout(r, 150));
    for (const t of this.conexoes.values()) t.fechar();
    this.escuta?.encerrar();
    await this.banco.cancelarAoDesconectar(`rooms/${this.salaId}`).catch(() => {});
    await this.banco.cancelarAoDesconectar(`lobby/${this.salaId}`).catch(() => {});
    await removerSala(this.banco, this.salaId).catch(() => {});
  }
}
