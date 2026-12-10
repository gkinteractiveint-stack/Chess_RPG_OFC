/**
 * buscaRanqueada.js — "Procurar partida" da ranqueada (sem criar mesa).
 *
 * Cada pessoa procurando deixa um ticket em ranked/fila/{modo}/{id}:
 *   { nome, trofeus, seq, av (avatar: foto pequena ou emoji), desde, sinal, par }
 * Todos ouvem a fila do modo. Quando dois tickets combinam (elos.combinam:
 * primeiro troféus e sequência parecidos; depois de alguns segundos, mesmo elo
 * ou um abaixo/acima), o de menor id faz uma TRANSAÇÃO que marca os dois com o
 * mesmo `par` (código da sala + cores). Ele vira o host da sala; o outro vê o
 * `par` no próprio ticket e entra. A transação garante que ninguém é pareado
 * duas vezes.
 *
 * Ninguém fica sem partida: se em ~8–12 s não aparecer ninguém, entra um
 * jogador da mesa (o mesmo esquema das mesas online), com troféus perto dos seus.
 */
import { combinam, distanciaPar } from "../perfil/elos.js";
import { gerarCodigo } from "./lobby.js";

const SINAL_MS = 3000;         // de quanto em quanto tempo o ticket diz "ainda estou aqui"
const VALIDO_MS = 9000;        // ticket sem sinal há mais que isso = pessoa sumiu
const PACIENCIA_MS = 2500;     // o par de id menor não agiu nesse tempo? o outro pareia
const BOT_MIN_MS = 8000, BOT_MAX_MS = 12000;

export class BuscaRanqueada {
  /**
   * @param {object} o
   * @param {object} o.banco
   * @param {{id:string, nome:string, trofeus:number, seq:number}} o.eu
   * @param {string} o.variante
   * @param {(par:object) => void} o.aoAchar
   *        par = { papel: "host"|"cliente", codigo, cor, adv: {id, nome, trofeus, seq} } ou { bot: true }
   * @param {number} [o.botEmMs]  quando chamar um jogador da mesa (testes)
   */
  constructor({ banco, eu, variante, aoAchar, botEmMs = null }) {
    this.banco = banco;
    this.eu = eu;
    this.variante = variante;
    this.aoAchar = aoAchar;
    this.caminho = `ranked/fila/${variante}`;
    this.meu = `${this.caminho}/${eu.id}`;
    this.fila = {};
    this.terminou = false;
    this.tentando = false;
    this.vistoEm = new Map(); // id → quando vi esse candidato pela 1ª vez
    this.botEmMs = botEmMs ?? BOT_MIN_MS + Math.random() * (BOT_MAX_MS - BOT_MIN_MS);
  }

  /** Segundos procurando. */
  get segundos() { return Math.max(0, Math.floor((this.banco.agora() - this.desde) / 1000)); }

  async iniciar() {
    this.desde = this.banco.agora();
    await this.gravarTicket();
    await this.banco.aoDesconectar(this.meu, { acao: "remover" });
    if (this.terminou) return;
    this.pararOuvir = this.banco.ouvir(this.caminho, (v) => { this.fila = v || {}; this.avaliar(); });
    this.ultimoSinal = Date.now();
    this.timer = setInterval(() => this.tique(), 500);
  }

  gravarTicket() {
    const { nome, trofeus, seq, av = null } = this.eu;
    return this.banco.gravar(this.meu, { nome, trofeus, seq, av, desde: this.desde, sinal: this.banco.agora(), par: null });
  }

  tique() {
    if (this.terminou) return;
    if (Date.now() - this.ultimoSinal >= SINAL_MS) {
      this.ultimoSinal = Date.now();
      const meu = this.fila[this.eu.id];
      if (meu && !meu.par) this.banco.atualizar(this.meu, { sinal: this.banco.agora() }).catch(() => {});
    }
    this.avaliar();
  }

  avaliar() {
    if (this.terminou || this.tentando) return;
    const meu = this.fila[this.eu.id];
    if (meu?.par) { this.concluir(meu.par); return; }
    if (!meu) return; // ainda gravando
    const agora = this.banco.agora();
    let melhor = null, nota = Infinity;
    for (const [id, t] of Object.entries(this.fila)) {
      if (id === this.eu.id || !t || t.par || agora - (t.sinal || 0) > VALIDO_MS) continue;
      const espera = agora - Math.min(meu.desde, t.desde || agora);
      if (!combinam(meu, t, espera)) continue;
      const n = distanciaPar(meu, t);
      if (n < nota) { nota = n; melhor = { id, ...t }; }
    }
    if (melhor) {
      if (!this.vistoEm.has(melhor.id)) this.vistoEm.set(melhor.id, Date.now());
      // Quem tem o menor id pareia (evita os dois tentando ao mesmo tempo); se ele demorar, vou eu.
      const minhaVez = this.eu.id < melhor.id || Date.now() - this.vistoEm.get(melhor.id) > PACIENCIA_MS;
      if (minhaVez) this.parear(melhor);
      return;
    }
    if (agora - this.desde >= this.botEmMs) this.chamarMesa();
  }

  async parear(c) {
    this.tentando = true;
    const codigo = gerarCodigo();
    const corHost = Math.random() < 0.5 ? "brancas" : "pretas";
    const outraCor = corHost === "brancas" ? "pretas" : "brancas";
    const eu = this.eu;
    try {
      await this.banco.transacao(this.caminho, (atual) => {
        const a = atual?.[eu.id], b = atual?.[c.id];
        if (!a || a.par || !b || b.par) return undefined;
        a.par = { papel: "host", codigo, cor: corHost, adv: { id: c.id, nome: b.nome, trofeus: b.trofeus, seq: b.seq, av: b.av || null } };
        b.par = { papel: "cliente", codigo, cor: outraCor, adv: { id: eu.id, nome: a.nome, trofeus: a.trofeus, seq: a.seq, av: a.av || null } };
        return atual;
      });
    } catch (e) {
      console.warn("[ranqueada] parear", e);
    }
    this.tentando = false;
    // o resultado chega pelo ouvir (meu ticket com par) → concluir
    const meu = this.fila[this.eu.id];
    if (meu?.par) this.concluir(meu.par);
  }

  /** Ninguém apareceu: marca o próprio ticket (para ninguém me parear agora) e chama a mesa. */
  async chamarMesa() {
    this.tentando = true;
    let ok = false;
    try {
      const r = await this.banco.transacao(this.meu, (t) => {
        if (!t || t.par) return undefined;
        return { ...t, par: { bot: true } };
      });
      ok = r.confirmada;
    } catch (e) {
      console.warn("[ranqueada] mesa", e);
    }
    this.tentando = false;
    if (ok) this.concluir({ bot: true });
    else this.avaliar(); // alguém me pareou no mesmo instante: segue o par
  }

  concluir(par) {
    if (this.terminou) return;
    this.terminou = true;
    this.parar();
    this.aoAchar(par);
  }

  parar() {
    clearInterval(this.timer);
    this.pararOuvir?.();
    this.pararOuvir = null;
    this.banco.cancelarAoDesconectar(this.meu).catch(() => {});
    this.banco.remover(this.meu).catch(() => {});
  }

  /** Botão "Cancelar". */
  cancelar() {
    if (this.terminou) return;
    this.terminou = true;
    this.parar();
  }
}
