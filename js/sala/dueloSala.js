/**
 * dueloSala.js — Chess TPS online: o host é o juiz do tiroteio ao vivo.
 *
 * Cada aparelho roda a própria peça (cover, mira, tiros) e manda ao host o que
 * fez; o host repassa ao adversário e cuida do que importa para o resultado:
 *
 *  • começo: espera os dois carregarem o 3D ("pronto") — ou o prazo — e manda
 *    "comecar" com a contagem; quem chegar atrasado recebe o tempo que sobra;
 *  • vida: quem atira detecta o acerto e manda o dano; o host limita ao máximo
 *    que a arma faz num disparo, desconta da vida oficial e repassa;
 *  • fim: alguém zerou ou o tempo acabou (maior % de vida vence; empate, a
 *    defesa segura a casa) → manda "fim" com a vida final e responde a
 *    pendência do duelo no motor.
 *
 * Mensagens (todas MSG.TT, campo k):
 *   participante → host: pronto · semTela · pos {p,e} · tiro {f,b,a,c}
 *                        · foguete {n,o,v} · explosao {n,p,b,a}
 *   host → participante: comecar {luta,tempo} · fim {hpA,hpB,motivo}
 *                        · e o que o adversário mandou (pos/tiro/foguete/explosao)
 *
 * Mesa com bot (botsMesa.js): o tiroteio roda inteiro na tela do humano, contra
 * a IA do tiroteio, e ele manda só o resultado: resultadoBot {ha, hb} (vida que
 * sobrou para atacante e defensor). Quem não manda nada em BOT_PRAZO_MS cai no sorteio.
 */
import { ARMAS, REGRAS_TPS as RT } from "../regras/tpsDados.js";

/** Contagem 3-2-1 da tela antes do FOGO (ms). */
export const INTRO_MS = 3250;
/** Quanto o host espera os dois carregarem o 3D antes de começar assim mesmo. */
export const PRAZO_PRONTO_MS = 12000;
/** Folga depois do relógio zerar (latência) antes de decidir pelo tempo. */
const FOLGA_FIM_MS = 1200;
/** Contra o bot: prazo para a tela do humano mandar o resultado (carregar + luta + folga). */
export const BOT_PRAZO_MS = (RT.TEMPO + 75) * 1000;

const REPASSA = new Set(["pos", "tiro", "foguete", "explosao"]);

export class DueloSala {
  /**
   * @param {object} o
   * @param {object} o.duelo     regras.duelo(estado): { id, atacante, a:{tipo,cor,hp,hpMax}, b:{...} }
   * @param {(cor:string, msg:object)=>void} o.enviar     manda uma mensagem TT para o jogador da cor
   * @param {(resp:{hpAtacante:number,hpDefensor:number})=>void} o.resolver   aplica o resultado no motor
   * @param {string|null} [o.bot]  cor do bot, se o duelo é contra o bot de uma mesa com bot
   */
  constructor({ duelo, enviar, resolver, bot = null }) {
    this.d = duelo;
    this.enviarPara = enviar;
    this.resolverMotor = resolver;
    this.hp = { a: duelo.a.hp, b: duelo.b.hp };
    this.prontos = new Set();
    this.inicioLuta = null;
    this.fimLuta = null;
    this.acabou = false;
    this.bot = bot === duelo.a.cor || bot === duelo.b.cor ? bot : null;
    if (this.bot) this.timerFim = setTimeout(() => this.sorteio(), BOT_PRAZO_MS);
    else this.timerPronto = setTimeout(() => this.comecar(), PRAZO_PRONTO_MS);
  }

  get id() { return this.d.id; }

  lado(cor) { return cor === this.d.a.cor ? "a" : cor === this.d.b.cor ? "b" : null; }
  outro(lado) { return lado === "a" ? "b" : "a"; }
  ficha(lado) { return this.d[lado]; }

  enviar(lado, msg) { this.enviarPara(this.ficha(lado).cor, { ...msg, d: this.d.id }); }

  /** Mensagem de um dos dois jogadores do duelo. */
  tratar(cor, m) {
    const eu = this.lado(cor);
    if (!eu || this.acabou || !m || m.d !== this.d.id) return;
    const k = m.k;
    if (this.bot) { this.tratarContraBot(cor, m); return; }
    if (k === "pronto") {
      this.prontos.add(eu);
      if (this.inicioLuta) this.enviar(eu, this.msgComecar()); // chegou atrasado
      else if (this.prontos.size === 2) this.comecar();
      return;
    }
    if (k === "semTela") { this.sorteio(); return; }
    if (!REPASSA.has(k) || !this.lutando()) return;

    const msg = { k };
    if (k === "pos") {
      msg.p = Math.max(0, Math.min(2, Math.floor(Number(m.p) || 0)));
      msg.e = Boolean(m.e);
    } else {
      // só repassa números (nada de texto vindo da rede)
      for (const campo of ["f", "b", "o", "v", "p"]) if (Array.isArray(m[campo])) msg[campo] = numeros(m[campo]);
      if (m.n != null) msg.n = Math.floor(Number(m.n) || 0);
      if (k === "tiro" || k === "explosao") {
        const dano = this.limitarDano(eu, k, m.a);
        if (dano) { msg.a = dano; msg.c = Boolean(m.c) && k === "tiro"; }
      }
    }
    this.enviar(this.outro(eu), msg);
    if (msg.a) this.ferir(this.outro(eu), msg.a, msg.c);
  }

  /** Contra o bot: só o humano fala, e só o resultado (ou "sem 3D"). */
  tratarContraBot(cor, m) {
    if (cor === this.bot) return;
    if (m.k === "semTela") { this.sorteio(); return; }
    if (m.k !== "resultadoBot") return;
    const atacanteA = this.d.a.cor === this.d.atacante;
    const fichaAt = atacanteA ? this.d.a : this.d.b, fichaDef = atacanteA ? this.d.b : this.d.a;
    const limpar = (v, max) => Math.max(0, Math.min(max, Math.round(Number(v) || 0)));
    let hpAt = limpar(m.ha, fichaAt.hp), hpDef = limpar(m.hb, fichaDef.hp);
    if (hpAt > 0 && hpDef > 0) return; // ninguém caiu: resultado inválido
    if (hpAt === 0 && hpDef === 0) hpDef = 1; // caíram juntos: a defesa segura a casa
    this.hp[atacanteA ? "a" : "b"] = hpAt;
    this.hp[atacanteA ? "b" : "a"] = hpDef;
    this.encerrar("");
  }

  lutando() {
    return this.inicioLuta != null && !this.acabou && Date.now() >= this.inicioLuta - 600;
  }

  /** O dano de um disparo nunca passa do que a arma faz (todos os projéteis na cabeça). */
  limitarDano(atirador, k, valor) {
    const arma = ARMAS[this.ficha(atirador).tipo];
    if (!arma || (k === "explosao") !== Boolean(arma.foguete)) return 0;
    const max = k === "explosao" ? arma.dano : arma.dano * arma.tiros * RT.CABECA_MULT;
    const dano = Math.round(Number(valor) || 0);
    return Math.max(0, Math.min(Math.ceil(max), dano));
  }

  ferir(alvo, dano, cabeca) {
    this.hp[alvo] = Math.max(0, this.hp[alvo] - dano);
    if (this.hp[alvo] <= 0) this.encerrar(cabeca ? "Tiro na cabeça!" : "");
  }

  msgComecar() {
    const agora = Date.now();
    return {
      k: "comecar",
      luta: Math.max(0, this.inicioLuta - agora),
      tempo: Math.max(0, this.fimLuta - Math.max(agora, this.inicioLuta)),
    };
  }

  comecar() {
    clearTimeout(this.timerPronto);
    if (this.inicioLuta || this.acabou) return;
    const agora = Date.now();
    this.inicioLuta = agora + INTRO_MS;
    this.fimLuta = this.inicioLuta + RT.TEMPO * 1000;
    for (const l of ["a", "b"]) if (this.prontos.has(l)) this.enviar(l, this.msgComecar());
    this.timerFim = setTimeout(() => this.tempoAcabou(), this.fimLuta - agora + FOLGA_FIM_MS);
  }

  /** Relógio zerou: maior porcentagem de vida vence; empate, a defesa segura a casa. */
  tempoAcabou() {
    if (this.acabou) return;
    const ka = this.hp.a / this.d.a.hpMax, kb = this.hp.b / this.d.b.hpMax;
    const atacante = this.d.a.cor === this.d.atacante ? "a" : "b";
    const vence = ka === kb ? this.outro(atacante) : ka > kb ? "a" : "b";
    this.hp[this.outro(vence)] = 0;
    this.hp[vence] = Math.max(1, this.hp[vence]);
    this.encerrar("⏱ Acabou o tempo!");
  }

  /** Um aparelho não consegue abrir o 3D: decide no "cara ou coroa" pesado pela vida (igual ao bot). */
  sorteio() {
    if (this.acabou) return;
    const chanceA = this.hp.a / (this.hp.a + this.hp.b || 1);
    const venceA = Math.random() < chanceA;
    this.hp.a = venceA ? Math.max(1, Math.round(this.hp.a * 0.5)) : 0;
    this.hp.b = venceA ? 0 : Math.max(1, Math.round(this.hp.b * 0.5));
    this.encerrar("Sem 3D neste aparelho: decidido na sorte");
  }

  encerrar(motivo) {
    if (this.acabou) return;
    this.acabou = true;
    this.destruir();
    const atacanteA = this.d.a.cor === this.d.atacante;
    const hpAtacante = atacanteA ? this.hp.a : this.hp.b;
    const hpDefensor = atacanteA ? this.hp.b : this.hp.a;
    for (const l of ["a", "b"]) this.enviar(l, { k: "fim", hpA: this.hp.a, hpB: this.hp.b, motivo });
    this.resolverMotor({ hpAtacante, hpDefensor });
  }

  destruir() {
    clearTimeout(this.timerPronto);
    clearTimeout(this.timerFim);
  }
}

/** Listas (até 2 níveis) só com números finitos, arredondados; no máximo 40 itens. */
function numeros(lista, nivel = 0) {
  return lista.slice(0, 40).map((v) => (Array.isArray(v) && nivel < 1 ? numeros(v, nivel + 1) : Math.round((Number(v) || 0) * 100) / 100));
}
