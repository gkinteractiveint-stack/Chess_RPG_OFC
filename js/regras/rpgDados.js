/**
 * rpgDados.js — Fichas de RPG de cada peça (vida, ataque, velocidade, poder).
 *
 * Só dados: tanto as regras (rpg.js) quanto a interface (tela de batalha,
 * ficha da peça, janela de regras) leem daqui. Para balancear o jogo, mexa
 * só neste arquivo.
 *
 *   hp   vida máxima (a vida perdida NÃO volta: a peça carrega o dano para
 *        o próximo confronto)
 *   atk  dano base de um ataque (varia ±15%, e o crítico faz ×1,5)
 *   vel  quem é mais rápido age primeiro em cada rodada da batalha
 *   poder  habilidade especial, uma vez por batalha
 */

export const FICHAS = {
  p: { nome: "Peão",   hp: 40,  atk: 10, vel: 4, poder: "estocada" },
  n: { nome: "Cavalo", hp: 60,  atk: 14, vel: 9, poder: "galope" },
  b: { nome: "Bispo",  hp: 55,  atk: 12, vel: 7, poder: "luz" },
  r: { nome: "Torre",  hp: 85,  atk: 15, vel: 3, poder: "bombarda" },
  q: { nome: "Dama",   hp: 100, atk: 18, vel: 8, poder: "tempestade" },
  k: { nome: "Rei",    hp: 120, atk: 13, vel: 5, poder: "grito" },
};

/**
 * Poderes. "alvo": precisa escolher um inimigo.
 * mult = multiplicador sobre o ataque; cura = fração da vida máxima.
 */
export const PODERES = {
  estocada:   { nome: "Estocada",        icone: "🗡", alvo: true,  mult: 1.8,
                desc: "Um golpe certeiro de 180% do ataque." },
  galope:     { nome: "Galope Duplo",    icone: "🐎", alvo: false, mult: 0.8, golpes: 2,
                desc: "Dois coices de 80% em inimigos aleatórios." },
  luz:        { nome: "Luz Sagrada",     icone: "✨", alvo: false, cura: 0.4,
                desc: "Cura 40% da vida do aliado mais ferido." },
  bombarda:   { nome: "Bombarda",        icone: "💥", alvo: false, mult: 0.7,
                desc: "Atinge TODOS os inimigos com 70% do ataque." },
  tempestade: { nome: "Tempestade Real", icone: "⚡", alvo: false, mult: 1.1,
                desc: "Raios em TODOS os inimigos: 110% do ataque." },
  grito:      { nome: "Grito de Guerra", icone: "📯", alvo: false, buff: 1.3, cura: 0.15,
                desc: "Aliados ganham +30% de ataque e curam 15% da vida." },
};

/** Regras gerais do modo RPG. */
export const REGRAS_RPG = {
  /** Contra-ataques com que cada lado começa. */
  CONTRA_INICIAL: 1,
  /** A cada N investidas (capturas tentadas) o lado ganha +1 contra-ataque. */
  INVESTIDAS_POR_CONTRA: 3,
  /** Máximo de aliados que cada líder leva para o confronto (3×3 no total). */
  MAX_AJUDANTES: 2,
  /** O rei pode ser levado como ajudante? (se morrer, o lado perde a partida) */
  REI_AJUDA: false,
  /** Chance de crítico e multiplicador. */
  CRITICO_CHANCE: 0.12,
  CRITICO_MULT: 1.5,
  /** "Defender" reduz o dano recebido até o próximo turno da peça. */
  DEFESA_MULT: 0.5,
  /** Variação do dano (0.15 = ±15%). */
  VARIACAO: 0.15,
};
