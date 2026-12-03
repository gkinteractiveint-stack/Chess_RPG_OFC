/**
 * catalogo.js — Tudo o que existe na lojinha e quanto cada partida paga.
 *
 * Os itens são só visuais (não mudam as regras), então o online continua justo.
 * Para criar um item novo basta acrescentar aqui: a loja, o perfil e o visual
 * leem desta lista. Preço 0 = vem de graça para todo mundo.
 */

/** Categorias da loja, na ordem das abas. */
export const CATEGORIAS = [
  { id: "tabuleiro", nome: "Tabuleiros", icone: "🏁" },
  { id: "pecas", nome: "Peças", icone: "♟" },
  { id: "arena", nome: "Arenas", icone: "🏟" },
  { id: "avatar", nome: "Avatares", icone: "🙂" },
  { id: "titulo", nome: "Títulos", icone: "🎖" },
];

/**
 * Itens. Campos por categoria:
 *   tabuleiro: clara, escura                  (cores das casas)
 *   pecas:     brancas[3], pretas[3], joiaB, joiaP  (gradientes do corpo e das joias)
 *   arena:     ceu[5], monte, chao[2], lua[3]  (céu de cima para baixo, morros, chão, lua/sol)
 *   avatar:    emoji
 *   titulo:    (só o nome)
 */
export const ITENS = [
  /* ---------------- tabuleiros ---------------- */
  { id: "tab-classico", cat: "tabuleiro", nome: "Clássico", preco: 0, clara: "#f0dcbf", escura: "#b27f58" },
  { id: "tab-esmeralda", cat: "tabuleiro", nome: "Esmeralda", preco: 80, clara: "#eeeed2", escura: "#6f9a52" },
  { id: "tab-oceano", cat: "tabuleiro", nome: "Oceano", preco: 120, clara: "#dcebf6", escura: "#4f7eb3" },
  { id: "tab-ametista", cat: "tabuleiro", nome: "Ametista", preco: 150, clara: "#ece0f7", escura: "#8a63b8" },
  { id: "tab-gelo", cat: "tabuleiro", nome: "Gelo Eterno", preco: 200, clara: "#f4f9fd", escura: "#93b4d1" },
  { id: "tab-lava", cat: "tabuleiro", nome: "Lava", preco: 250, clara: "#ffd8ad", escura: "#b8402a" },
  { id: "tab-noite", cat: "tabuleiro", nome: "Meia-noite", preco: 300, clara: "#7a83a8", escura: "#2c3152" },
  { id: "tab-ouro", cat: "tabuleiro", nome: "Ouro Real", preco: 500, clara: "#fff0bf", escura: "#c4932a" },

  /* ---------------- peças ---------------- */
  { id: "pc-padrao", cat: "pecas", nome: "Marfim & Ébano", preco: 0,
    brancas: ["#ffffff", "#f6f0e3", "#c9bda3"], pretas: ["#6a6f82", "#33363f", "#121318"], joiaB: ["#fff", "#ffd166", "#c98a00"], joiaP: ["#ffd6f0", "#e0459b", "#7a0f4b"] },
  { id: "pc-madeira", cat: "pecas", nome: "Madeira Nobre", preco: 120,
    brancas: ["#fff3dc", "#e9c891", "#b98a4e"], pretas: ["#8a5a36", "#5a3720", "#2a170b"], joiaB: ["#fff", "#9be37a", "#3d8a1f"], joiaP: ["#fff", "#ffb347", "#b35c00"] },
  { id: "pc-marmore", cat: "pecas", nome: "Mármore & Jade", preco: 180,
    brancas: ["#ffffff", "#e8ecf1", "#aab4c0"], pretas: ["#4fbf8f", "#1f7a55", "#0b3a27"], joiaB: ["#fff", "#7fd3ff", "#1f7ab3"], joiaP: ["#fff", "#ffe08a", "#b38a00"] },
  { id: "pc-rubi", cat: "pecas", nome: "Rubi & Safira", preco: 250,
    brancas: ["#ffd0d6", "#e8455d", "#8a1024"], pretas: ["#b9d4ff", "#3567d6", "#0d2263"], joiaB: ["#fff", "#ffd166", "#c98a00"], joiaP: ["#fff", "#c0f0ff", "#4cc9f0"] },
  { id: "pc-neon", cat: "pecas", nome: "Neon", preco: 350,
    brancas: ["#eaffff", "#4cf0e0", "#0b8f9e"], pretas: ["#ffd1f7", "#e040c8", "#5c0a63"], joiaB: ["#fff", "#fffb8a", "#d4c400"], joiaP: ["#fff", "#8affc1", "#14b86a"] },
  { id: "pc-ouro", cat: "pecas", nome: "Ouro & Prata", preco: 450,
    brancas: ["#fff7cc", "#ffd24a", "#b07d00"], pretas: ["#f2f4f8", "#9aa3b5", "#4a5161"], joiaB: ["#fff", "#ff6b8a", "#b3123a"], joiaP: ["#fff", "#7fd3ff", "#1f7ab3"] },

  /* ---------------- arenas da batalha ---------------- */
  { id: "ar-crepusculo", cat: "arena", nome: "Crepúsculo", preco: 0,
    ceu: ["#1b1446", "#4a2a6e", "#c0607a", "#f3a76b", "#2a1a3a"], monte: "#251735", chao: ["#3b2f52", "#241a36"], lua: ["#fffbe6", "#ffe08a", "#e6a817"] },
  { id: "ar-floresta", cat: "arena", nome: "Floresta", preco: 150,
    ceu: ["#0d2b1f", "#1f5a43", "#6fbf8f", "#d8f3a8", "#13261a"], monte: "#173a2a", chao: ["#3e7a4f", "#24503a"], lua: ["#ffffff", "#fff3b0", "#f2c94c"] },
  { id: "ar-deserto", cat: "arena", nome: "Deserto", preco: 200,
    ceu: ["#3a1c71", "#a54b7a", "#e58a6b", "#ffcf8b", "#5a3418"], monte: "#7a4626", chao: ["#c79a5c", "#9c7039"], lua: ["#fffbe6", "#ffd27a", "#ff9e40"] },
  { id: "ar-neve", cat: "arena", nome: "Pico Nevado", preco: 250,
    ceu: ["#0f2350", "#2f5fa8", "#7fc4e8", "#e6f6ff", "#3a4f6e"], monte: "#d9e6f2", chao: ["#d3deeb", "#a8b9cf"], lua: ["#ffffff", "#e8f4ff", "#a9cbe8"] },
  { id: "ar-abismo", cat: "arena", nome: "Abismo", preco: 400,
    ceu: ["#000000", "#1a0033", "#5a189a", "#c77dff", "#0b0016"], monte: "#10002b", chao: ["#3c096c", "#1d0438"], lua: ["#ffffff", "#e0aaff", "#9d4edd"] },

  /* ---------------- avatares ---------------- */
  { id: "av-sorriso", cat: "avatar", nome: "Sorriso", preco: 0, emoji: "🙂" },
  { id: "av-oculos", cat: "avatar", nome: "Estiloso", preco: 30, emoji: "😎" },
  { id: "av-raposa", cat: "avatar", nome: "Raposa", preco: 50, emoji: "🦊" },
  { id: "av-robo", cat: "avatar", nome: "Robô", preco: 60, emoji: "🤖" },
  { id: "av-fogo", cat: "avatar", nome: "Em Chamas", preco: 60, emoji: "🔥" },
  { id: "av-et", cat: "avatar", nome: "Alienígena", preco: 80, emoji: "👽" },
  { id: "av-mago", cat: "avatar", nome: "Mago", preco: 100, emoji: "🧙" },
  { id: "av-ninja", cat: "avatar", nome: "Ninja", preco: 100, emoji: "🥷" },
  { id: "av-lobo", cat: "avatar", nome: "Lobo", preco: 120, emoji: "🐺" },
  { id: "av-leao", cat: "avatar", nome: "Leão", preco: 150, emoji: "🦁" },
  { id: "av-dragao", cat: "avatar", nome: "Dragão", preco: 220, emoji: "🐉" },
  { id: "av-coroa", cat: "avatar", nome: "Majestade", preco: 300, emoji: "👑" },

  /* ---------------- títulos ---------------- */
  { id: "ti-novato", cat: "titulo", nome: "Novato", preco: 0 },
  { id: "ti-peao", cat: "titulo", nome: "Peão Valente", preco: 40 },
  { id: "ti-cavaleiro", cat: "titulo", nome: "Cavaleiro Errante", preco: 100 },
  { id: "ti-estrategista", cat: "titulo", nome: "Estrategista", preco: 180 },
  { id: "ti-guerreiro", cat: "titulo", nome: "Mestre das Batalhas", preco: 300 },
  { id: "ti-rei", cat: "titulo", nome: "Rei do Tabuleiro", preco: 500 },
  { id: "ti-lenda", cat: "titulo", nome: "Lenda Viva", preco: 1000 },
];

export const ITEM = Object.fromEntries(ITENS.map((i) => [i.id, i]));

/** O que todo perfil novo já tem equipado. */
export const PADRAO = { tabuleiro: "tab-classico", pecas: "pc-padrao", arena: "ar-crepusculo", avatar: "av-sorriso", titulo: "ti-novato" };

/** Quanto cada partida paga (em moedas 🪙). */
export const RECOMPENSAS = {
  INICIAIS: 50,                 // presente de boas-vindas
  BOT: { facil: 10, medio: 20, dificil: 35, mestre: 60 }, // vitória contra o bot, por nível
  ONLINE_VITORIA: 30,
  EMPATE_FRACAO: 0.4,           // empate paga 40% da vitória
  DERROTA: 4,                   // participação (só se a partida teve lances de verdade)
  LANCES_MINIMOS: 10,           // menos que isso (ex.: desistir logo) não paga participação
  BATALHA_VENCIDA: 4,           // cada batalha RPG que você ganhou
  REI_DERRUBADO: 10,            // derrubou o rei inimigo numa batalha
  PRIMEIRA_VITORIA_DIA: 20,     // bônus da primeira vitória do dia
  SEQUENCIA: 5,                 // a partir da 3ª vitória seguida
};
