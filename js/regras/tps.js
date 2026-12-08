/**
 * tps.js — Chess TPS: o Xadrez RPG com tiroteio no lugar da batalha por turnos.
 *
 *  • Xadrez normal, vida das peças e contra-ataques iguais ao RPG.
 *  • Quando uma peça investe sobre outra, o dono da atacada pode gastar 1
 *    contra-ataque e partir para o TIROTEIO (1×1, só as duas peças).
 *  • O tiroteio acontece em 3D na tela (js/ui/tiroteio.js): cada peça com a
 *    sua arma (tpsDados.js), 3 paredes de cover de cada lado. A tela devolve
 *    a vida que sobrou para cada um — quem zerou morre, como no RPG.
 *  • Atacante vence → toma a casa. Defensor vence → o atacante morre.
 *
 * Estado: o mesmo do RPG; a pendência do duelo é
 *   pend = { tipo: "duelo", cor, d: { id, de, para, alvo, promocao, san, atacante,
 *            a: { tipo, cor, casa, hp, hpMax }, b: { ...defensor } } }
 *
 * Contra o bot e online (info.modos). No online o host é o juiz do tiroteio
 * ao vivo (js/sala/dueloSala.js) e responde o duelo com a vida final.
 */
import { RPG, internoRPG as I } from "./rpg.js";
import { FICHAS } from "./rpgDados.js";

const congelar = I.congelar;

/** Só os líderes vão para o tiroteio (o RPG monta equipes de até 3). */
function soLideres(estado) {
  const p = estado.pend;
  if (p?.tipo !== "confronto") return estado;
  return congelar({
    ...estado,
    pend: { ...p, equipes: { atacantes: p.equipes.atacantes.slice(0, 1), defensores: p.equipes.defensores.slice(0, 1) } },
  });
}

export const TPS = {
  ...RPG,
  info: { id: "tps", nome: "Chess TPS", colunas: 8, linhas: 8, modos: ["bot", "online"] },
  batalha: undefined, // não tem batalha por turnos: tem duelo()

  aplicar(estado, jogada) {
    const r = RPG.aplicar(estado, jogada);
    return r.erro ? r : { ...r, estado: soLideres(r.estado) };
  },

  pendencia(estado) {
    const p = estado.pend;
    if (!p) return null;
    return p; // "confronto" (decisão) ou "duelo" (a tela do tiroteio responde)
  },

  /**
   * confronto → { confrontar: bool }
   * duelo     → { hpAtacante, hpDefensor }  (vida que sobrou; quem perdeu tem 0)
   */
  responder(estado, resposta, cor) {
    const p = estado.pend;
    if (!p) return { erro: "Não há nada para responder" };
    if (p.cor !== cor) return { erro: "Não é a sua vez" };

    if (p.tipo === "confronto") {
      if (!resposta?.confrontar) return RPG.responder(estado, resposta, cor);
      const s = I.copiar(estado);
      s.contra[cor]--;
      s.nb++;
      const ficha = (e) => ({ tipo: e.tipo, cor: e.cor, casa: e.casa, hp: e.hp, hpMax: FICHAS[e.tipo].hp });
      s.pend = {
        tipo: "duelo", cor: p.atacante,
        d: {
          id: s.nb, de: p.de, para: p.para, alvo: p.alvo, promocao: p.promocao, san: p.san, atacante: p.atacante,
          a: ficha(p.equipes.atacantes[0]), b: ficha(p.equipes.defensores[0]),
        },
      };
      return { estado: congelar(s) };
    }

    // duelo: aplica o resultado do tiroteio
    const d = p.d;
    const limpar = (v, max) => Math.max(0, Math.min(max, Math.round(Number(v) || 0)));
    let hpA = limpar(resposta?.hpAtacante, d.a.hp);
    let hpB = limpar(resposta?.hpDefensor, d.b.hp);
    if (hpA > 0 && hpB > 0) return { erro: "O tiroteio ainda não terminou" };
    if (hpA === 0 && hpB === 0) hpB = 1; // os dois caíram juntos: a defesa segura a casa
    const s = I.copiar(estado);
    const b = {
      id: d.id, de: d.de, para: d.para, alvo: d.alvo, promocao: d.promocao, san: d.san, atacante: d.atacante,
      tiroteio: true, log: [],
      u: [
        { uid: 0, cor: d.a.cor, tipo: d.a.tipo, casa: d.de, hp: hpA, lider: true },
        { uid: 1, cor: d.b.cor, tipo: d.b.tipo, casa: d.alvo, hp: hpB, lider: true },
      ],
    };
    const lance = I.concluirBatalha(s, b);
    return { estado: congelar(s), lance };
  },

  /** O bot decide o confronto como no RPG; o tiroteio ele joga na tela (IA do tiroteio). */
  respostaBot(estado, cor) {
    const p = estado.pend;
    if (!p || p.cor !== cor || p.tipo !== "confronto") return null;
    return RPG.respostaBot(estado, cor);
  },

  /** Duelo em andamento (para a tela do tiroteio) ou null. */
  duelo(estado) {
    return estado.pend?.tipo === "duelo" ? estado.pend.d : null;
  },
};
