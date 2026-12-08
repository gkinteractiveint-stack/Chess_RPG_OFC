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
 *              textura?  "camo" | "pedra" | "risca" | "grama" | "sakura" | "bizarro" | "doce"  (desenho por cima das casas)
 *              imagem?   foto das 64 casas (assets/skins/…), no lugar das cores; mini = miniatura da loja
 *   pecas:     brancas[3], pretas[3], joiaB, joiaP  (gradientes do corpo e das joias)
 *              enfeite?  "rosto" | "anime" | "medieval" | "soldado" | "mafia" | "bizarro"  (desenhos por cima, enfeites.js)
 *              padrao?   "camo" | "risca" | "bandeira"  (estampa no corpo; bandeira usa bandeiras: [das brancas, das pretas])
 *              sprite?   pasta em assets/skins com as peças em imagem (bp.webp … pk.webp): troca o desenho todo
 *   arena:     ceu[5], monte, chao[2], lua[3]  (céu de cima para baixo, morros, chão, lua/sol)
 *              cena?     cenário e partículas (ui/cenas.js)
 *   avatar:    emoji  (ou foto: true = a foto que o jogador enviou)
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
  { id: "tab-gramado", cat: "tabuleiro", nome: "Gramado da Copa", preco: 150, clara: "#a6dc72", escura: "#4f9a35", textura: "grama" },
  { id: "tab-selva", cat: "tabuleiro", nome: "Selva", preco: 170, clara: "#d6dcae", escura: "#56703c", textura: "camo" },
  { id: "tab-camuflado", cat: "tabuleiro", nome: "Camuflado", preco: 200, clara: "#cbbf94", escura: "#6b6a3f", textura: "camo" },
  { id: "tab-doce", cat: "tabuleiro", nome: "Algodão-doce", preco: 200, clara: "#fff1f7", escura: "#8ec9ea", textura: "doce" },
  { id: "tab-pedra", cat: "tabuleiro", nome: "Pedra do Castelo", preco: 240, clara: "#d8d1c2", escura: "#71695a", textura: "pedra" },
  { id: "tab-sakura", cat: "tabuleiro", nome: "Sakura", preco: 260, clara: "#ffe6f1", escura: "#e58db6", textura: "sakura" },
  { id: "tab-mafia", cat: "tabuleiro", nome: "Terno da Máfia", preco: 280, clara: "#c4c4c4", escura: "#474747", textura: "risca" },
  { id: "tab-madeira-torneio", cat: "tabuleiro", nome: "Madeira de Torneio", preco: 400, clara: "#e9d2a6", escura: "#6e4529",
    imagem: "assets/skins/tab-madeira.webp", mini: "assets/skins/tab-madeira-mini.webp" },
  { id: "tab-bizarro", cat: "tabuleiro", nome: "Ameaça Bizarra", preco: 350, clara: "#ffe066", escura: "#7d3cb0", textura: "bizarro" },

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
  { id: "pc-rostinhos", cat: "pecas", nome: "Rostinhos", preco: 280, enfeite: "rosto",
    brancas: ["#fffdf0", "#ffe9a8", "#e8b84f"], pretas: ["#d9c2ff", "#8f5bd6", "#4a2385"], joiaB: ["#fff", "#ff8fab", "#d6336c"], joiaP: ["#fff", "#9be7ff", "#2a9fd6"] },
  { id: "pc-camuflado", cat: "pecas", nome: "Camuflado", preco: 300, padrao: "camo",
    brancas: ["#efe3c0", "#cdb98a", "#9a8558"], pretas: ["#6f7d45", "#3f4a26", "#1d2310"], joiaB: ["#fff", "#e3c770", "#9a7a20"], joiaP: ["#fff", "#a3c46a", "#4f6b22"] },
  { id: "pc-br-ar", cat: "pecas", nome: "Brasil × Argentina", preco: 300, padrao: "bandeira", bandeiras: ["br", "ar"],
    brancas: ["#ffffff", "#f6f0e3", "#c9bda3"], pretas: ["#6a6f82", "#33363f", "#121318"], joiaB: ["#fff", "#ffdf00", "#c9a800"], joiaP: ["#fff", "#f6b40e", "#b07d00"] },
  { id: "pc-pt-es", cat: "pecas", nome: "Portugal × Espanha", preco: 300, padrao: "bandeira", bandeiras: ["pt", "es"],
    brancas: ["#ffffff", "#f6f0e3", "#c9bda3"], pretas: ["#6a6f82", "#33363f", "#121318"], joiaB: ["#fff", "#ffe600", "#c9a800"], joiaP: ["#fff", "#f1bf00", "#a37f00"] },
  { id: "pc-it-fr", cat: "pecas", nome: "Itália × França", preco: 300, padrao: "bandeira", bandeiras: ["it", "fr"],
    brancas: ["#ffffff", "#f6f0e3", "#c9bda3"], pretas: ["#6a6f82", "#33363f", "#121318"], joiaB: ["#fff", "#ffd166", "#c98a00"], joiaP: ["#fff", "#ffd166", "#c98a00"] },
  { id: "pc-de-jp", cat: "pecas", nome: "Alemanha × Japão", preco: 300, padrao: "bandeira", bandeiras: ["de", "jp"],
    brancas: ["#ffffff", "#f6f0e3", "#c9bda3"], pretas: ["#6a6f82", "#33363f", "#121318"], joiaB: ["#fff", "#ffce00", "#b38f00"], joiaP: ["#fff", "#ff6b8a", "#bc002d"] },
  { id: "pc-selva", cat: "pecas", nome: "Soldado da Selva", preco: 350, enfeite: "soldado",
    brancas: ["#f1e8c9", "#c9b98a", "#8c7b4d"], pretas: ["#86935a", "#4c5630", "#23290f"], joiaB: ["#fff", "#d9c27a", "#8c7020"], joiaP: ["#fff", "#b5c97a", "#56702a"] },
  { id: "pc-medieval", cat: "pecas", nome: "Medieval", preco: 380, enfeite: "medieval",
    brancas: ["#ffffff", "#d3dae4", "#838e9e"], pretas: ["#70747e", "#3b3e46", "#141519"], joiaB: ["#fff", "#7fb4ff", "#1f4fb3"], joiaP: ["#fff", "#ff7a7a", "#a3121f"] },
  { id: "pc-mafia", cat: "pecas", nome: "Máfia Italiana", preco: 420, enfeite: "mafia", padrao: "risca",
    brancas: ["#f4f4f4", "#c2c2c2", "#808080"], pretas: ["#6e6e6e", "#3c3c3c", "#151515"], joiaB: ["#fff", "#e8e8e8", "#9a9a9a"], joiaP: ["#fff", "#c9c9c9", "#5a5a5a"] },
  { id: "pc-anime", cat: "pecas", nome: "Anime Brilhante", preco: 480, enfeite: "anime",
    brancas: ["#ffffff", "#ffd6ec", "#f28dc0"], pretas: ["#9fb4ff", "#5054d6", "#1f1b6e"], joiaB: ["#fff", "#fff3a8", "#ffb800"], joiaP: ["#fff", "#a8fff0", "#18c9b0"] },
  { id: "pc-artdeco", cat: "pecas", nome: "Art Déco", preco: 320, sprite: "deco",
    brancas: ["#fffaf0", "#f3e3c3", "#c9a36e"], pretas: ["#6d5a9c", "#3a2f5c", "#1c1630"], joiaB: ["#fff", "#5fe0d0", "#1a9c8c"], joiaP: ["#fff", "#ffc56b", "#c98a00"] },
  { id: "pc-madeira-classica", cat: "pecas", nome: "Madeira Clássica", preco: 400, sprite: "madeira",
    brancas: ["#fff3dc", "#e2c08a", "#b08850"], pretas: ["#55524f", "#2a2826", "#0e0d0c"], joiaB: ["#fff", "#e2c08a", "#b08850"], joiaP: ["#fff", "#8a8580", "#2a2826"] },
  { id: "pc-marmore-real", cat: "pecas", nome: "Mármore Real", preco: 500, sprite: "pedra",
    brancas: ["#ffffff", "#ece6da", "#bdb3a1"], pretas: ["#5f646c", "#2e3238", "#101215"], joiaB: ["#fff", "#e3c27a", "#9a7a30"], joiaP: ["#fff", "#e3c27a", "#9a7a30"] },
  { id: "pc-bizarro", cat: "pecas", nome: "Ameaça Bizarra", preco: 550, enfeite: "bizarro",
    brancas: ["#fff7b0", "#ffcb3d", "#e07800"], pretas: ["#e7adff", "#9d33d8", "#3e0a66"], joiaB: ["#fff", "#ff5fa2", "#b3005c"], joiaP: ["#fff", "#5ff2ff", "#008fb3"] },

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
  { id: "ar-selva", cat: "arena", nome: "Selva Úmida", preco: 250, cena: "selva",
    ceu: ["#0e1f17", "#26473a", "#7c9a72", "#c9d6a2", "#1a2a18"], monte: "#1f3a24", chao: ["#4b5a2e", "#2f3a1c"], lua: ["#ffffff", "#f6f1c8", "#c9c27a"] },
  { id: "ar-estadio", cat: "arena", nome: "Copa das Nações", preco: 260, cena: "estadio",
    ceu: ["#06122e", "#123a7a", "#2f6fc0", "#8cc3ff", "#10203a"], monte: "#0d1a33", chao: ["#56a63a", "#3f8a2a"], lua: ["#ffffff", "#e8f4ff", "#9cc7ff"] },
  { id: "ar-doces", cat: "arena", nome: "Terra dos Rostinhos", preco: 280, cena: "doces",
    ceu: ["#ffb3d1", "#ffd1e6", "#ffe9a8", "#fff6d6", "#f7b8d6"], monte: "#f49ac1", chao: ["#ffd6e8", "#c6ecff"], lua: ["#ffffff", "#fff3a0", "#ffc94d"] },
  { id: "ar-castelo", cat: "arena", nome: "Castelo Medieval", preco: 300, cena: "castelo",
    ceu: ["#0f1030", "#2e2a5c", "#8a5a7a", "#e6a06a", "#1a1424"], monte: "#1c1830", chao: ["#6f6758", "#4a4438"], lua: ["#fffbe6", "#ffe08a", "#e6a817"] },
  { id: "ar-base", cat: "arena", nome: "Base Camuflada", preco: 300, cena: "base",
    ceu: ["#0d130c", "#25331f", "#56653d", "#a9a66b", "#1c2214"], monte: "#2a3320", chao: ["#7a7048", "#565033"], lua: ["#ffffff", "#f0edc8", "#b9b37a"] },
  { id: "ar-cidade", cat: "arena", nome: "Noite da Máfia", preco: 320, cena: "cidade",
    ceu: ["#050505", "#1c1c1f", "#3e3e44", "#7b7b82", "#121214"], monte: "#141416", chao: ["#3a3a3d", "#232325"], lua: ["#ffffff", "#e6e6e6", "#9a9a9a"] },
  { id: "ar-sakura", cat: "arena", nome: "Céu de Anime", preco: 350, cena: "sakura",
    ceu: ["#3a1d6e", "#8a4fd1", "#ff8fc7", "#ffd1e8", "#5a2a6e"], monte: "#4a2466", chao: ["#ffc2de", "#e48ab8"], lua: ["#ffffff", "#ffe6f4", "#ff9ccf"] },
  { id: "ar-bizarro", cat: "arena", nome: "Ameaça Bizarra", preco: 450, cena: "bizarro",
    ceu: ["#1a0030", "#5b0f8a", "#c2187a", "#ffd23f", "#2a0a3a"], monte: "#2a0640", chao: ["#ffcc33", "#7d2ab0"], lua: ["#ffffff", "#fff176", "#ff9800"] },

  /* ---------------- avatares ---------------- */
  { id: "av-foto", cat: "avatar", nome: "Sua foto", preco: 0, foto: true }, // a foto fica no perfil (perfil.foto)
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
  LANCES_MINIMOS: 10,           // menos que isso (ex.: desistir logo) não paga participação; online = partida anulada (pote devolvido)
  VITORIAS_MESMO_ADV_DIA: 3,    // vitórias online que pagam moedas contra a mesma pessoa, por dia
  BATALHA_VENCIDA: 4,           // cada batalha RPG que você ganhou
  REI_DERRUBADO: 10,            // derrubou o rei inimigo numa batalha
  PRIMEIRA_VITORIA_DIA: 20,     // bônus da primeira vitória do dia
  SEQUENCIA: 5,                 // a partir da 3ª vitória seguida
};
