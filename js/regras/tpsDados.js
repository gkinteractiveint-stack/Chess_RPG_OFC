/**
 * tpsDados.js — Chess TPS: a arma de cada peça, as regras do duelo e o jeito
 * de jogar do bot em cada nível. Só dados: para balancear, mexa aqui.
 *
 * Arma:
 *   dano       dano de cada projétil (a vida é a mesma do RPG: rpgDados.js)
 *   tiros      projéteis por disparo (escopeta solta vários)
 *   cadencia   segundos entre um disparo e outro
 *   pente      tiros antes de recarregar
 *   recarga    segundos para recarregar
 *   dispersao  abertura dos tiros (radianos): 0 = vai exatamente na mira
 *   zoom       aproximação da câmera ao mirar
 *   quadril    abertura extra atirando sem mirar (terceira pessoa)
 *   auto       segurar o botão continua atirando
 *   foguete    dispara um projétil lento que explode (raio = área da explosão)
 *   precisaoBot  quanto a arma ajuda (ou atrapalha) a pontaria do bot
 *   parede     dano de cada projétil num bloco da parede (bloco tem REGRAS_TPS.BLOCO_VIDA)
 */
export const ARMAS = {
  p: { nome: "Pistola",           icone: "🔫", dano: 10, tiros: 1, cadencia: 0.3,  pente: 12, recarga: 1.1, dispersao: 0.01,  zoom: 1.4, quadril: 0.03, auto: false, precisaoBot: 1, parede: 14,
       desc: "Leve e rápida. 12 tiros. Lasca a parede aos poucos." },
  n: { nome: "Escopeta",          icone: "💥", dano: 6,  tiros: 8, cadencia: 0.85, pente: 6,  recarga: 1.9, dispersao: 0.05,  zoom: 1.2, quadril: 0.025, auto: false, precisaoBot: 0.55, parede: 7,
       desc: "8 bagos por tiro: abre muito de longe e esburaca a parede." },
  b: { nome: "Rifle de precisão", icone: "🎯", dano: 38, tiros: 1, cadencia: 1.3,  pente: 4,  recarga: 2.1, dispersao: 0,     zoom: 3.4, quadril: 0.08, auto: false, precisaoBot: 1.2, parede: 55,
       desc: "Mira com zoom e tiro certeiro. Fura um bloco em 2 tiros." },
  r: { nome: "Bazuca",            icone: "🚀", dano: 45, tiros: 1, cadencia: 1.2,  pente: 1,  recarga: 2.4, dispersao: 0.004, zoom: 1.5, quadril: 0.02, auto: false, precisaoBot: 1, parede: 0,
       foguete: { velocidade: 26, raio: 1.7 }, desc: "Foguete que explode e arranca um pedaço da parede." },
  q: { nome: "Fuzil de assalto",  icone: "⚡", dano: 7,  tiros: 1, cadencia: 0.11, pente: 30, recarga: 1.9, dispersao: 0.02,  zoom: 1.9, quadril: 0.04, auto: true,  precisaoBot: 0.8, parede: 10,
       desc: "Automático: segure para rajada. 30 tiros." },
  k: { nome: "Revólver de ouro",  icone: "👑", dano: 22, tiros: 1, cadencia: 0.55, pente: 6,  recarga: 1.7, dispersao: 0.006, zoom: 1.7, quadril: 0.03, auto: false, precisaoBot: 1.05, parede: 34,
       desc: "Tiro pesado e preciso. 6 balas." },
};

/** Regras do duelo. */
export const REGRAS_TPS = {
  /** Duração máxima do duelo (s). Acabou o tempo: perde quem tem menos vida (em %); empate → a defesa fica. */
  TEMPO: 45,
  /** Tiro na cabeça multiplica o dano (não vale para a bazuca). */
  CABECA_MULT: 1.6,
  /**
   * Cada parede é uma grade de blocos (colunas × linhas). Todo tiro que pega
   * num bloco tira a "parede" da arma; bloco zerado cai e abre uma brecha —
   * dá para atirar (e levar tiro) por ela.
   */
  PAREDE_COLUNAS: 5,
  PAREDE_LINHAS: 5,
  BLOCO_VIDA: 100,
  /** A parede deixa de proteger quando sobra menos que isso dos blocos do meio (onde a peça se esconde). */
  PAREDE_PROTEGE: 0.45,
  /** Explosão da bazuca nos blocos: dano no centro e alcance (m). */
  FOGUETE_PAREDE: { dano: 170, raio: 1.25 },
  /** Explosão do outro lado da parede: só uma parte do dano passa. */
  EXPLOSAO_ATRAS_PAREDE: 0.4,
};

/**
 * O bot no tiroteio, por nível:
 *   reacao     segundos até começar a acertar depois de ver você exposto
 *   precisao   chance base de cada tiro acertar
 *   espiar     [mín, máx] segundos que fica fora do cover atirando
 *   cover      [mín, máx] segundos escondido antes de sair de novo
 *   troca      chance de correr para outra parede em vez de espiar
 *   contra     se você ficar exposto muito tempo, ele sai mais cedo para revidar
 */
export const IA_TPS = {
  facil:   { reacao: 0.95, precisao: 0.24, espiar: [0.9, 1.6], cover: [1.8, 3.2], troca: 0.12, contra: false },
  medio:   { reacao: 0.7,  precisao: 0.36, espiar: [1.0, 1.9], cover: [1.4, 2.6], troca: 0.18, contra: true },
  dificil: { reacao: 0.48, precisao: 0.48, espiar: [1.1, 2.1], cover: [1.0, 2.0], troca: 0.24, contra: true },
  mestre:  { reacao: 0.32, precisao: 0.6,  espiar: [1.2, 2.3], cover: [0.8, 1.6], troca: 0.3,  contra: true },
};
