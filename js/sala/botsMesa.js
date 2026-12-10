/**
 * botsMesa.js — Mesas online com um "jogador" simulado esperando gente.
 *
 * No lobby sempre aparecem MESAS_BOT (5) mesas, cada uma com um nome humano
 * (sorteado por dia: todo mundo vê os mesmos nomes no mesmo dia) e um nível:
 * 1 muito fácil, 1 fácil, 2 médios e 1 difícil.
 *
 * Quem clica numa delas vira o HOST de uma sala pública de verdade, com o bot
 * sentado do outro lado (BotMesa roda no aparelho do host). A sala aparece no
 * lobby para todo mundo; quando alguém de verdade entra na FILA, o bot sai da
 * mesa assim que a partida dele acabar (ganhando ou perdendo) e o próximo da
 * fila senta. Se depois sobrar um assento vago e ninguém esperando, o bot volta
 * para segurar quem ficou sozinho.
 *
 * O bot joga pelo MESMO motor que todos (motor.jogar / motor.responder), só que
 * direto no host, sem rede. No Chess TPS o tiroteio contra o bot roda na tela
 * do humano (IA do tiroteio) e o resultado volta pelo juiz (DueloSala modo bot).
 */
import { pedirJogadaBot, jogadaGenerica } from "../jogo/botGenerico.js";
import { restante, relogioLivre } from "../jogo/relogio.js";
import { corOposta } from "../regras/interface.js";
import { corDe, nomeDe } from "./estadoSala.js";

/** As 5 mesas. nivel = motor de xadrez; tiro = IA do tiroteio (Chess TPS). */
export const MESAS_BOT = [
  { slot: "m1", nivel: "muitoFacil", tiro: "facil", variante: "rpg", tempo: "10+0" },
  { slot: "m2", nivel: "facil", tiro: "facil", variante: "classico", tempo: "10+0" },
  { slot: "m3", nivel: "medio", tiro: "medio", variante: "rpg", tempo: "10+5" },
  { slot: "m4", nivel: "medio", tiro: "medio", variante: "tps", tempo: "10+0" },
  { slot: "m5", nivel: "dificil", tiro: "dificil", variante: "classico", tempo: "5+0" },
];

/**
 * [nome, artigo] — o artigo monta "Mesa da Ana" / "Mesa do Caio".
 * Nomes, apelidos e jeitos de escrever variados, como num lobby de verdade.
 */
const NOMES = [
  ["Ana Clara", "a"], ["Lucas Matos", "o"], ["Bia Ferreira", "a"], ["Rafa Souza", "o"], ["Mariana", "a"],
  ["João Pedro", "o"], ["Duda", "a"], ["Gui Oliveira", "o"], ["Larissa M.", "a"], ["Thiago", "o"],
  ["Camila Rocha", "a"], ["Pedrinho", "o"], ["Júlia", "a"], ["Felipe Lima", "o"], ["Nanda", "a"],
  ["Vitor Hugo", "o"], ["Letícia", "a"], ["Caio", "o"], ["Isa Martins", "a"], ["Bruno", "o"],
  ["Gabi", "a"], ["Matheus R.", "o"], ["Carol", "a"], ["Diego", "o"], ["Manu", "a"],
  ["Leo Costa", "o"], ["Sofia", "a"], ["Henrique", "o"], ["Lari", "a"], ["Arthur", "o"],
  ["Rodrigo S.", "o"], ["Paulinha", "a"], ["Zé Carlos", "o"], ["Vivi", "a"], ["Marcão", "o"],
  ["Fê Andrade", "a"], ["Juninho", "o"], ["Tati", "a"], ["Dudu", "o"], ["Lu Barbosa", "a"],
  ["Kaique", "o"], ["Rebeca", "a"], ["Nico", "o"], ["Malu", "a"], ["Tiago Mendes", "o"],
  ["Yasmin", "a"], ["Biel", "o"], ["Clarinha", "a"], ["Renan", "o"], ["Dani Lopes", "a"],
  ["Samuel", "o"], ["Nath", "a"], ["Fabinho", "o"], ["Helena", "a"], ["Igor", "o"],
  ["Mari Santos", "a"], ["Otávio", "o"], ["Lívia", "a"], ["Cadu", "o"], ["Bruna K.", "a"],
  ["Davi", "o"], ["Thaís", "a"], ["Rafinha", "o"], ["Cecília", "a"], ["Enzo", "o"],
  ["Jéssica", "a"], ["Murilo", "o"], ["Pri", "a"], ["Wesley", "o"], ["Lorena", "a"],
  ["Alemão", "o"], ["Giovana", "a"], ["Fernandinho", "o"], ["Ju Ribeiro", "a"], ["Heitor", "o"],
  ["Bela", "a"], ["Gustavo P.", "o"], ["Rafaela", "a"], ["Toninho", "o"], ["Aline", "a"],
  ["Vini", "o"], ["Sabrina", "a"], ["Edu", "o"], ["Beatriz", "a"], ["Léo", "o"],
  ["Mila", "a"], ["Danilo", "o"], ["Natália", "a"], ["Xandão", "o"], ["Lara", "a"],
];

/** Cada mesa troca de "pessoa" a cada 2 h, cada uma num horário diferente. */
export const TROCA_MS = 2 * 3600e3;

/** Número pseudoaleatório com semente (mulberry32). */
function sorteador(semente) {
  let a = semente >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Os nomes de cada mesa são separados (nomes[i % 5]): duas mesas nunca têm o mesmo nome. */
const nomesDaMesa = (i) => NOMES.filter((_, k) => k % MESAS_BOT.length === i);

/** Em que "turno" de 2 h a mesa i está (os turnos são escalonados entre as mesas). */
const turno = (i, agora) => Math.floor((agora + (i * TROCA_MS) / MESAS_BOT.length) / TROCA_MS);

function nomeNoTurno(i, t) {
  const lista = nomesDaMesa(i);
  const k = Math.floor(sorteador(t * 7919 + i * 104729 + 17)() * lista.length);
  const anterior = Math.floor(sorteador((t - 1) * 7919 + i * 104729 + 17)() * lista.length);
  return lista[k === anterior ? (k + 1) % lista.length : k]; // nunca o mesmo de antes
}

function montarPerfil(m, [nome, art], quando) {
  return { ...m, id: `bot-${m.slot}`, nome, nomeMesa: `Mesa d${art} ${nome}`, ate: quando };
}

/**
 * As mesas de agora, com nomes diferentes entre si (mesma lista em todo
 * aparelho no mesmo momento). Cada mesa troca de nome a cada 2 h.
 * → [{ slot, id, nome, nomeMesa, nivel, tiro, variante, tempo, ate }]  (ate = quando troca)
 */
export function mesasAgora(agora = Date.now()) {
  return MESAS_BOT.map((m, i) => {
    const t = turno(i, agora);
    const ate = (t + 1) * TROCA_MS - (i * TROCA_MS) / MESAS_BOT.length;
    return montarPerfil(m, nomeNoTurno(i, t), ate);
  });
}

/** Outra "pessoa" para a mesa (o bot saiu e quem volta é outro), evitando nomes já vistos na sala. */
export function outraPessoa(perfil, evitar = []) {
  const i = MESAS_BOT.findIndex((m) => m.slot === perfil.slot);
  const fora = new Set([perfil.nome, ...evitar]);
  let lista = nomesDaMesa(i).filter(([n]) => !fora.has(n));
  if (!lista.length) lista = NOMES.filter(([n]) => !fora.has(n));
  const [nome] = lista[Math.floor(Math.random() * lista.length)];
  return { ...perfil, nome };
}

/** Um nome qualquer da lista (ranqueada: quem entra quando ninguém aparece na busca). */
export function nomeAleatorio(evitar = []) {
  const fora = new Set(evitar);
  const lista = NOMES.filter(([n]) => !fora.has(n));
  return lista[Math.floor(Math.random() * lista.length)][0];
}

/** Frases prontas e emojis do chat (o bot também usa). */
export const FRASES_CHAT = ["Boa sorte! 🍀", "Boa jogada! 👏", "Ops! 😅", "Vou te pegar! 😈", "Bom jogo! 🤝"];
export const EMOJIS_CHAT = ["😂", "😡", "😭", "👍", "🔥", "😎", "🤔", "👑"];

const rnd = (a, b) => a + Math.random() * (b - a);
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const um = (lista) => lista[Math.floor(Math.random() * lista.length)];

/** Quanto o bot "pensa" (ms), para parecer gente: rápido na abertura e no aperto. */
function tempoPensar(nivel, nLances, msRestante) {
  if (msRestante != null && msRestante < 20000) return rnd(400, 900);
  if (msRestante != null && msRestante < 60000) return rnd(700, 1600);
  if (nLances < 6) return rnd(900, 2200);
  const base = { muitoFacil: [1200, 3800], facil: [1300, 4200], medio: [1600, 5200], dificil: [1400, 4600] }[nivel] || [1500, 4500];
  return rnd(...base);
}

export class BotMesa {
  /**
   * @param {object} o
   * @param {import("./hostSala.js").HostSala} o.host
   * @param {object} o.perfil   uma entrada de mesasAgora()
   */
  constructor({ host, perfil }) {
    this.host = host;
    this.perfil = perfil;
    this.id = perfil.id;
    this.chaveAcao = null;     // o que o bot já está tratando (não agenda duas vezes)
    this.timerVolta = null;
    this.timerRevanche = null;
    this.ativo = true;
    this.ritmo = 1;            // multiplica todas as esperas (os testes aceleram)
    this.vistos = new Set();   // nomes que já passaram por esta sala (quem volta é sempre outro)
    this.trocas = 0;
    // fica até o fim do turno da mesa no lobby (no mínimo uns 20 min, para não sair logo de cara)
    this.trocaEm = Math.max(perfil.ate || 0, Date.now() + 20 * 60e3);
  }

  /** O bot saiu: quem sentar depois é outra "pessoa" (outro nome, outro id). */
  trocarPessoa() {
    this.vistos.add(this.perfil.nome);
    const naSala = Object.values(this.e.participantes).map((p) => p.nome);
    this.perfil = outraPessoa(this.perfil, [...this.vistos, ...naSala]);
    this.id = `bot-${this.perfil.slot}-${++this.trocas}`;
    this.trocaEm = Date.now() + TROCA_MS * rnd(0.9, 1.1);
    this.chaveAcao = null;
    this.fimVisto = null;
  }

  /** Tchau na hora (antes de sair da sala, senão a mensagem não sai). */
  despedir(texto) {
    if (!this.e.participantes[this.id]) return;
    this.host.transmitir({ tipo: "chat", de: this.id, nome: this.nome, texto });
  }

  /** Espera "humana" escalada pelo ritmo. */
  ms(v) { return v * this.ritmo; }

  get e() { return this.host.estado; }
  get cor() { return corDe(this.e, this.id); }
  get nome() { return this.perfil.nome; }

  /** Senta o bot (num assento livre; aleatório se os dois estiverem vagos). */
  sentar() {
    const e = this.e;
    const livres = ["brancas", "pretas"].filter((c) => !e.mesa[c]);
    if (!livres.length || this.cor) return false;
    e.participantes[this.id] = { nome: this.nome, conectado: true, moedas: 0, bot: true, tiro: this.perfil.tiro };
    e.espectadores = e.espectadores.filter((x) => x !== this.id);
    const minha = e.config.ranqueada?.jogadores?.[this.id]?.cor; // ranqueada: o assento sorteado na busca
    this.host.sentar(this.id, minha && livres.includes(minha) ? minha : um(livres));
    return true;
  }

  /** Sai da mesa e da sala (deu lugar a alguém de verdade). */
  sair(motivo = "") {
    const e = this.e;
    const cor = this.cor;
    if (cor) e.mesa[cor] = null;
    this.host.sentadoEm.delete(this.id);
    e.revanche = e.revanche.filter((x) => x !== this.id);
    e.espectadores = e.espectadores.filter((x) => x !== this.id);
    delete e.participantes[this.id];
    if (motivo) this.host.avisar(motivo, "info");
    this.trocarPessoa();
  }

  /** Alguém de verdade esperando na fila? */
  temGenteNaFila() {
    return this.e.fila.some((id) => this.host.conexoes.has(id));
  }

  falar(texto, atraso = rnd(600, 1600)) {
    const id = this.id, nome = this.nome; // quem falou (se o bot trocar de pessoa, a fala não muda de dono)
    setTimeout(() => {
      if (!this.ativo || this.host.encerrada || this.id !== id || !this.e.participantes[id]) return;
      this.host.transmitir({ tipo: "chat", de: id, nome, texto });
    }, this.ms(atraso));
  }

  /** Chamado pelo host depois de cada publicação: o bot olha a mesa e age. */
  aoPublicar() {
    if (!this.ativo || this.host.encerrada) return;
    const h = this.host;
    const m = h.motor;
    const cor = this.cor;
    if (!cor) { this.talvezVoltar(); return; }
    if (!m) return;
    if (m.resultado) { this.aoFim(m); return; }
    clearTimeout(this.timerRevanche);

    // Proposta de empate do humano: o bot pensa um pouco e recusa.
    if (this.e.propostaEmpate === corOposta(cor) && this.chaveEmpate !== m.lances.length) {
      this.chaveEmpate = m.lances.length;
      setTimeout(() => {
        if (h.motor !== m || m.resultado || this.e.propostaEmpate !== corOposta(cor)) return;
        this.e.propostaEmpate = null;
        h.avisar(`${this.nome} recusou o empate`, "alerta");
        h.publicar();
      }, this.ms(rnd(1500, 3000)));
    }

    const p = m.pendencia;
    const chave = p
      ? `${m.lances.length}|${p.tipo}|${p.cor}|${p.tipo === "batalha" ? `${p.batalha.id}:${p.batalha.log.length}` : ""}`
      : m.regras.simultaneo
        ? `${m.regras.chaveRodada(m.estado)}|plano|${m.podeJogar(cor)}` // rodada simultânea: planeja junto com a pessoa
        : `${m.lances.length}|vez|${m.vezDe}`;
    if (chave === this.chaveAcao) return;
    this.chaveAcao = chave;

    if (p) {
      if (p.cor !== cor || p.tipo === "duelo") return; // duelo: a tela do humano joga (DueloSala modo bot)
      const atraso = p.tipo === "batalha" ? rnd(2600, 3800) : rnd(1400, 2600);
      setTimeout(() => {
        if (this.chaveAcao !== chave || h.motor !== m || m.resultado) return;
        const atual = m.pendencia;
        if (!atual || atual.cor !== cor) return;
        const resp = m.regras.respostaBot(m.estado, cor);
        if (resp && m.responder(resp, cor, Date.now()).ok) h.publicar();
      }, this.ms(atraso));
      return;
    }
    if (m.podeJogar(cor)) this.jogar(m, chave);
  }

  async jogar(m, chave) {
    const h = this.host;
    const cor = this.cor;
    const inicio = Date.now();
    const ms = relogioLivre(m.relogio) ? null : restante(m.relogio, cor, inicio);
    const alvo = this.ms(tempoPensar(this.perfil.nivel, m.lances.length, ms));
    let jogada = null;
    try {
      jogada = await pedirJogadaBot(m.regras, m.estado, this.perfil.nivel, cor);
    } catch (err) {
      console.warn("[bot] motor falhou, jogando no genérico", err);
    }
    const falta = alvo - (Date.now() - inicio);
    if (falta > 0) await esperar(falta);
    if (!this.ativo || this.chaveAcao !== chave || h.motor !== m || m.resultado || m.pendencia || !m.podeJogar(cor)) return;
    let r = jogada ? m.jogar(jogada, cor, Date.now()) : { ok: false };
    if (!r.ok) {
      const outra = await jogadaGenerica(m.regras, m.estado);
      if (outra) r = m.jogar(outra, cor, Date.now());
    }
    if (!r.ok) return;
    this.e.propostaEmpate = null;
    const lance = m.ultimoLance;
    if (lance?.captura && Math.random() < 0.1) this.falar(um(["😎", "🔥", "Hehe 😈"]));
    h.publicar();
  }

  /** Partida acabou: com gente na fila o host tira o bot no giro; sem fila, o bot pede revanche. */
  aoFim(m) {
    if (this.fimVisto === m) return;
    this.fimVisto = m;
    const res = m.resultado;
    const cor = this.cor;
    if (res && cor && m.lances.length > 2) {
      if (res.vencedor === cor) { if (Math.random() < 0.7) this.falar(um(["Bom jogo! 🤝", "gg 🤝", "Foi por pouco! 😅"])); }
      else if (res.vencedor) { if (Math.random() < 0.8) this.falar(um(["Boa jogada! 👏", "Bom jogo! 🤝", "😭", "Mandou bem! 👏"])); }
      else this.falar("Bom jogo! 🤝");
    }
    clearTimeout(this.timerRevanche);
    if (this.e.config.ranqueada) return; // ranqueada: uma partida só, sem revanche
    this.timerRevanche = setTimeout(() => {
      const h = this.host;
      if (!this.ativo || h.encerrada || h.motor !== m || !this.cor || this.temGenteNaFila()) return;
      if (Date.now() >= this.trocaEm) {
        // deu o tempo dessa "pessoa": ela vai embora e logo outra senta no lugar
        this.despedir(um(["Vou nessa, pessoal! 👋", "Tenho que ir, gg! 👋", "Valeu pelas partidas! 🤝"]));
        this.sair(`🚪 ${this.nome} saiu da mesa`);
        h.publicar();
        return;
      }
      if (Math.random() < 0.6) this.falar(um(["Mais uma? 😄", "Revanche? 😈", "Bora de novo!"]), 200);
      h.pedirRevanche(this.id);
    }, this.ms(rnd(3000, 5000)));
  }

  /**
   * Assento vago, ninguém na fila e alguém de verdade sentado sozinho:
   * o bot volta para a mesa para segurar essa pessoa.
   */
  talvezVoltar() {
    const h = this.host, e = this.e;
    const pode = () => !h.encerrada && this.ativo && !this.cor && !h.partidaEmAndamento() && h.assentoLivre()
      && !e.fila.length && !e.chamada && !h.rotacaoPendente
      && ["brancas", "pretas"].some((c) => e.mesa[c] && h.conexoes.has(e.mesa[c]));
    if (!pode()) { clearTimeout(this.timerVolta); this.timerVolta = null; return; }
    if (this.timerVolta) return;
    this.timerVolta = setTimeout(() => {
      this.timerVolta = null;
      if (!pode()) return;
      if (!this.sentar()) return;
      h.avisar(`👋 ${this.nome} sentou na mesa`, "info", "sala");
      if (Math.random() < 0.6) this.falar(um(["Bora! 😎", "Boa sorte! 🍀", "Oi! 👋", "Opa, bora jogar?"]));
      h.talvezIniciarPartida();
      h.publicar();
    }, this.ms(rnd(3500, 6000)));
  }

  /** O host vai girar a mesa: o bot sai para dar lugar a quem está na fila. */
  darLugar() {
    if (!this.cor) return false;
    const proximo = this.e.fila.find((id) => this.host.conexoes.has(id));
    this.despedir(um(["gg, até mais! 👋", "Bom jogo! Vou dar uma volta 👋", "Tchau, pessoal! 👋"]));
    this.sair(`🔄 ${this.nome} saiu da mesa${proximo ? ` para ${nomeDe(this.e, proximo)} jogar` : ""}`);
    return true;
  }

  destruir() {
    this.ativo = false;
    clearTimeout(this.timerVolta);
    clearTimeout(this.timerRevanche);
  }
}
