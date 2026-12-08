/**
 * aleatorioCartas.js — As cartas de casualidade do modo Super Aleatório.
 * Só dados e textos (a UI lê daqui para desenhar a carta). Quem aplica cada
 * efeito é aleatorio.js.
 *
 *   tipo "regra"       muda as regras por `dur` lances (meio-lances: 4 = 2 de cada lado)
 *   tipo "instantanea" mexe no tabuleiro uma vez, na hora em que sai
 *
 * Para criar uma carta nova: adicione aqui e implemente o efeito em aleatorio.js
 * (regras: no gerador de lances; instantâneas: em INSTANTANEAS).
 */

/** De quantos em quantos lances sai uma carta (sorteado a cada vez, sempre acima de 5). */
export const INTERVALO_CARTAS = { min: 6, max: 10 };

export const CARTAS = [
  // ───────────── regras (duram alguns lances)
  { id: "inverso", tipo: "regra", dur: 6, icone: "🔄", nome: "Mundo Invertido", texto: "Os peões andam e capturam para trás!" },
  { id: "contra", tipo: "regra", dur: 4, icone: "🪃", nome: "Contra-Captura", texto: "Quem captura é quem morre! A peça atacada fica onde está." },
  { id: "imortal", tipo: "regra", dur: 4, icone: "😇", nome: "Imortalidade", texto: "As peças das {lado} não podem ser capturadas." },
  { id: "paz", tipo: "regra", dur: 4, icone: "🕊️", nome: "Trégua", texto: "Ninguém pode capturar ninguém." },
  { id: "sede", tipo: "regra", dur: 6, icone: "🩸", nome: "Sede de Sangue", texto: "Se der para capturar, capturar é obrigatório!" },
  { id: "cavalaria", tipo: "regra", dur: 6, icone: "🐴", nome: "Cavalaria", texto: "Todas as peças (menos o rei) também pulam como cavalo." },
  { id: "turbo", tipo: "regra", dur: 6, icone: "💨", nome: "Peões Turbo", texto: "Os peões podem andar 2 casas a qualquer momento." },
  { id: "furia", tipo: "regra", dur: 6, icone: "😤", nome: "Fúria dos Peões", texto: "Os peões capturam em todas as direções em volta deles." },
  { id: "reiguerreiro", tipo: "regra", dur: 4, icone: "👑", nome: "Rei Guerreiro", texto: "O rei anda como a dama!" },
  { id: "lentidao", tipo: "regra", dur: 6, icone: "🐢", nome: "Lentidão", texto: "Torres, bispos e damas andam no máximo 2 casas." },
  { id: "portal", tipo: "regra", dur: 6, icone: "🌀", nome: "Portal", texto: "As bordas se ligam: quem sai pela coluna a entra pela h, e vice-versa." },
  { id: "fantasma", tipo: "regra", dur: 4, icone: "👻", nome: "Fantasmas", texto: "Torres, bispos e damas atravessam as outras peças." },
  { id: "gelo", tipo: "regra", dur: 6, icone: "🧊", nome: "Era do Gelo", texto: "{tipo} estão congelados e não podem se mexer." },
  { id: "confusao", tipo: "regra", dur: 6, icone: "😵", nome: "Confusão", texto: "Torres andam como bispos e bispos andam como torres." },
  { id: "camelo", tipo: "regra", dur: 6, icone: "🐪", nome: "Cavalo Maluco", texto: "Os cavalos pulam 3 + 1 em vez de 2 + 1." },
  { id: "lateral", tipo: "regra", dur: 6, icone: "🦀", nome: "Caranguejo", texto: "Os peões também andam de lado." },
  { id: "canibal", tipo: "regra", dur: 4, icone: "🍖", nome: "Canibalismo", texto: "Vale capturar as próprias peças (menos o rei)." },
  { id: "semrecuo", tipo: "regra", dur: 6, icone: "⛔", nome: "Sem Recuo", texto: "Nenhuma peça pode andar para trás." },
  { id: "revolta", tipo: "regra", dur: 4, icone: "✊", nome: "Revolta dos Peões", texto: "Só os peões e o rei podem se mexer." },
  { id: "explosivo", tipo: "regra", dur: 4, icone: "💥", nome: "Capturas Explosivas", texto: "Toda captura explode as peças em volta (menos reis e peões)." },
  { id: "conversao", tipo: "regra", dur: 4, icone: "🧲", nome: "Conversão", texto: "Capturar converte a peça inimiga para o seu lado. Sua peça fica onde estava." },
  { id: "blindados", tipo: "regra", dur: 6, icone: "🛡️", nome: "Peões Blindados", texto: "Os peões não podem ser capturados." },
  // ───────────── instantâneas (acontecem na hora)
  { id: "terremoto", tipo: "instantanea", icone: "🌋", nome: "Terremoto", texto: "O chão tremeu! Várias peças escorregaram para casas vizinhas." },
  { id: "bagunca", tipo: "instantanea", icone: "🌪️", nome: "Bagunça", texto: "As peças de cada lado (menos reis e peões) trocaram de lugar entre si." },
  { id: "metamorfose", tipo: "instantanea", icone: "🦋", nome: "Metamorfose", texto: "Uma peça de cada lado se transformou em outra." },
  { id: "promocao", tipo: "instantanea", icone: "⚡", nome: "Promoção Relâmpago", texto: "O peão mais avançado de cada lado virou dama!" },
  { id: "rebaixamento", tipo: "instantanea", icone: "📉", nome: "Rebaixamento", texto: "As damas viraram peões!" },
  { id: "meteoro", tipo: "instantanea", icone: "☄️", nome: "Chuva de Meteoros", texto: "Um meteoro destruiu uma peça de cada lado." },
  { id: "reforcos", tipo: "instantanea", icone: "🎺", nome: "Reforços", texto: "Cada lado ganhou 2 peões novos." },
  { id: "espelho", tipo: "instantanea", icone: "🪞", nome: "Espelho", texto: "O tabuleiro foi espelhado: a coluna a virou h!" },
  { id: "ressurreicao", tipo: "instantanea", icone: "✨", nome: "Ressurreição", texto: "Cada lado trouxe de volta a melhor peça que tinha perdido." },
  { id: "traicao", tipo: "instantanea", icone: "🗡️", nome: "Traição", texto: "Uma peça de cada lado mudou de time!" },
  { id: "teleporte", tipo: "instantanea", icone: "🔮", nome: "Teletransporte", texto: "Cada rei trocou de lugar com uma peça aliada." },
];

export const CARTA_POR_ID = Object.fromEntries(CARTAS.map((c) => [c.id, c]));

const NOME_LADO = { w: "brancas", b: "pretas" };
const NOME_TIPO = { n: "Os cavalos", b: "Os bispos", r: "As torres", q: "As damas" };

/** Texto final da carta sorteada (troca {lado} e {tipo} pelo que saiu no sorteio). */
export function textoCarta(carta) {
  const def = CARTA_POR_ID[carta?.id];
  if (!def) return "";
  return def.texto
    .replace("{lado}", NOME_LADO[carta.lado] || "?")
    .replace("{tipo}", NOME_TIPO[carta.tipo] || "As peças");
}
