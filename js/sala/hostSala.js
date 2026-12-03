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
 * Etapa 3 trará a fila; Etapa 4, heartbeat/reconexão/migração.
 */
import { CONFIG } from "../config.js";
import { MSG, limparTexto } from "../rede/protocolo.js";
import { criarParLocal } from "../rede/transporte.js";
import { EscutaHost } from "../rede/conexao.js";
import { MotorPartida, textoResultado } from "../jogo/motorPartida.js";
import { restante } from "../jogo/relogio.js";
import { corOposta } from "../regras/interface.js";
import { criarEstadoSala, calcularSucessao, corDe, diffCampos, nomeDe } from "./estadoSala.js";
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
   */
  constructor({ banco, salaId, config, meuId, meuNome, criadaEm }) {
    this.banco = banco;
    this.salaId = salaId;
    this.meuId = meuId;
    this.meuNome = meuNome;
    this.criadaEm = criadaEm || banco.agora();
    this.estado = criarEstadoSala({ salaId, config, hostId: meuId });
    this.conexoes = new Map();     // id → Transporte
    this.motor = null;             // MotorPartida da partida atual
    this.mesaDaPartida = null;     // quem estava sentado quando a partida começou
    this.publicado = null;         // último estado enviado (para calcular deltas)
    this.timers = [];
    this.ultimoResumo = "";
  }

  /** Liga tudo. Devolve o transporte do lado CLIENTE para a tela do host. */
  async iniciar() {
    this.escuta = new EscutaHost({
      banco: this.banco,
      salaId: this.salaId,
      aoConectar: (t, meta) => this.novaConexao(t, meta),
    });
    this.hostPeerId = await this.escuta.iniciar();
    // Etapa 2: se o host fechar a aba, a sala some do lobby. (Etapa 4 troca isso pela migração.)
    await this.banco.aoDesconectar(`rooms/${this.salaId}`, { acao: "remover" });
    await this.banco.aoDesconectar(`lobby/${this.salaId}`, { acao: "remover" });
    await this.atualizarLobby(true);

    const [ladoHost, ladoCliente] = criarParLocal();
    this.novaConexao(ladoHost, { id: this.meuId });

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

  avisar(texto, nivel = "info") { this.transmitir({ tipo: MSG.AVISO, texto, nivel }); }

  aoFechar(t) {
    const id = t.idParticipante;
    if (!id || this.conexoes.get(id) !== t) return; // conexão antiga já substituída
    this.conexoes.delete(id);
    const e = this.estado;
    const nome = nomeDe(e, id);
    const cor = corDe(e, id);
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
      this.avisar(`${nome} saiu da sala`);
    }
    e.espectadores = e.espectadores.filter((x) => x !== id);
    delete e.participantes[id];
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

      case MSG.SENTAR: {
        if (cor) return; // já está sentado
        const pedida = m.cor === "brancas" || m.cor === "pretas" ? m.cor : null;
        const livre = pedida && !e.mesa[pedida] ? pedida : !e.mesa.brancas ? "brancas" : !e.mesa.pretas ? "pretas" : null;
        if (!livre) { t.enviar({ tipo: MSG.AVISO, texto: "Não há assento livre", nivel: "erro" }); return; }
        e.mesa[livre] = id;
        e.espectadores = e.espectadores.filter((x) => x !== id);
        this.avisar(`${nomeDe(e, id)} sentou de ${livre}`, "sucesso");
        this.talvezIniciarPartida();
        this.publicar();
        break;
      }

      case MSG.LEVANTAR:
        if (!cor || this.partidaEmAndamento()) return;
        e.mesa[cor] = null;
        e.revanche = [];
        if (!e.espectadores.includes(id)) e.espectadores.push(id);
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
        if (!e.revanche.includes(id)) e.revanche.push(id);
        if (e.mesa.brancas && e.mesa.pretas && e.revanche.includes(e.mesa.brancas) && e.revanche.includes(e.mesa.pretas)) {
          // Revanche: cores invertidas.
          e.mesa = { brancas: e.mesa.pretas, pretas: e.mesa.brancas };
          this.iniciarPartida();
        } else {
          this.avisar(`${nomeDe(e, id)} quer revanche!`, "info");
        }
        this.publicar();
        break;

      case MSG.CHAT: {
        const texto = limparTexto(m.texto, 200);
        if (texto) this.transmitir({ tipo: MSG.CHAT, de: id, nome: nomeDe(e, id), texto });
        break;
      }

      default:
        // Tipos das próximas etapas (fila, heartbeat...) chegam aqui e são ignorados.
        break;
    }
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
    const voltando = Boolean(corDe(e, id) || e.espectadores.includes(id));
    if (!voltando && !e.config.permiteEspectadores && e.mesa.brancas && e.mesa.pretas) {
      t.enviar({ tipo: MSG.RECUSADO, motivo: "A sala está cheia e não aceita espectadores" });
      setTimeout(() => t.fechar(), 300);
      return;
    }
    t.idParticipante = id;
    this.conexoes.set(id, t);
    e.participantes[id] = { nome: limparTexto(m.nome) || "Anônimo", conectado: true };
    if (!voltando) e.espectadores.push(id);
    this.publicar();
    t.enviar({ tipo: MSG.ESTADO_COMPLETO, estado: this.publicado });
    if (id !== this.meuId) this.avisar(`${e.participantes[id].nome} entrou na sala`);
  }

  /* ================================================================ partida */

  partidaEmAndamento() { return Boolean(this.motor && !this.motor.resultado); }

  /** Começa quando os dois assentos estão ocupados e não há partida (ou a última acabou e a mesa mudou). */
  talvezIniciarPartida() {
    const { brancas, pretas } = this.estado.mesa;
    if (!brancas || !pretas || this.partidaEmAndamento()) return;
    const mesmaMesa = this.mesaDaPartida && this.mesaDaPartida.brancas === brancas && this.mesaDaPartida.pretas === pretas;
    if (this.motor && mesmaMesa) return; // mesma dupla: espera a revanche
    this.iniciarPartida();
  }

  iniciarPartida() {
    const e = this.estado;
    this.motor = new MotorPartida({ regrasId: e.config.variante, tempo: e.config.tempo });
    this.mesaDaPartida = { ...e.mesa };
    e.revanche = [];
    e.propostaEmpate = null;
    this.avisar(`Partida começou: ${nomeDe(e, e.mesa.brancas)} (brancas) × ${nomeDe(e, e.mesa.pretas)} (pretas)`, "sucesso");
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
    e.ordemSucessao = calcularSucessao(e);
    return JSON.parse(JSON.stringify(e));
  }

  /** Incrementa a versão e manda só o que mudou. */
  publicar() {
    const anterior = this.publicado;
    const novo = this.montarEstado();
    const campos = diffCampos(anterior, novo);
    if (anterior && !Object.keys(campos).length) return;
    novo.versao = (anterior?.versao || 0) + 1;
    this.estado.versao = novo.versao;
    this.publicado = novo;
    if (anterior) this.transmitir({ tipo: MSG.ESTADO_DELTA, versao: novo.versao, base: anterior.versao, campos });
    this.atualizarLobby(false);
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
      criadaEm: this.criadaEm,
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
    this.encerrada = true;
    this.timers.forEach(clearInterval);
    this.transmitir({ tipo: MSG.AVISO, texto: "O host encerrou a sala", nivel: "alerta" });
    await new Promise((r) => setTimeout(r, 150));
    for (const t of this.conexoes.values()) t.fechar();
    this.escuta?.encerrar();
    await this.banco.cancelarAoDesconectar(`rooms/${this.salaId}`).catch(() => {});
    await this.banco.cancelarAoDesconectar(`lobby/${this.salaId}`).catch(() => {});
    await removerSala(this.banco, this.salaId).catch(() => {});
  }
}
