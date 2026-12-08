/**
 * config.js — TODAS as configurações ajustáveis do jogo ficam aqui.
 *
 * - CONFIG: regras da sala, fila, tempos de rede etc. (usadas a partir da Etapa 2/3/4).
 * - FIREBASE_CONFIG: credenciais do seu projeto Firebase (placeholders por enquanto;
 *   o passo a passo para preenchê-las vem na Etapa 2 / README).
 *
 * Por que um arquivo separado? Assim você troca comportamento e credenciais
 * sem mexer na lógica, e pode ter um config diferente por ambiente.
 */

export const CONFIG = {
  /** "vencedorFica" | "doisSaem" — como a fila gira ao fim de cada partida. */
  ROTACAO: "vencedorFica",
  /** Vagas na fila de espera. */
  VAGAS_FILA: 5,
  /** Se a sala aceita espectadores. */
  PERMITE_ESPECTADORES: true,
  /** Segundos para aceitar o assento quando chega a vez. */
  TEMPO_ACEITAR_ASSENTO: 15,
  /** Pausa entre o fim da partida e o giro da mesa (dá tempo de ver o resultado). */
  ATRASO_ROTACAO_MS: 4000,
  /** Segundos que um jogador da mesa tem para reconectar. */
  TEMPO_RECONEXAO: 60,
  /** Intervalo do heartbeat do host (ms). */
  HEARTBEAT_MS: 1000,
  /** Sem heartbeat do host por este tempo → migração de host (ms). */
  TIMEOUT_HOST_MS: 4000,
  /** Variante usada quando nada for escolhido ("rpg" = xadrez com batalhas; "classico"). */
  VARIANTE_PADRAO: "rpg",

  /* ----- Modo RPG: músicas da batalha ----- */
  /** Faixas da batalha. "fanfare" = segundo em que começa a fanfarra final da música:
   *  enquanto a luta dura, a música volta para "loop" antes de chegar lá; quando a luta
   *  acaba, pula direto para a fanfarra. Ajuste os segundos se o corte não ficar no ponto certo. */
  MUSICA_BATALHA: {
    // fanfare = segundo em que a fanfarra começa (2:53); fim = onde o som acaba
    // (o arquivo tem silêncio depois disso, que não precisamos esperar).
    normal: { src: "assets/musica/Combate_pecas_normais.mp3", loop: 0, fanfare: 173, fim: 178.3 },
    rei: { src: "assets/musica/Combate_rei_envolvido.mp3", loop: 0, fanfare: 173, fim: 178.3 },
    // Chess TPS: sem fanfarra; o som some aos 166s, então volta ao começo antes disso
    tps: { src: "assets/musica/Confronto_TPS.mp3", loop: 0, fanfare: 166, fim: 177.4 },
  },
  /** Online: segundos para decidir um confronto / escolher a ação na batalha.
   *  Se acabar, o host decide sozinho (deixa capturar / ação automática). */
  RPG_TEMPO_DECISAO: 20,
  RPG_TEMPO_ACAO: 30,
  /** Música calma do tabuleiro: toca em loop durante a partida e pausa na batalha. */
  MUSICA_TABULEIRO: "assets/musica/Song_Of_Calm_Play.mp3",
  /** Volume das músicas (0 a 1). */
  VOLUME_MUSICA: 0.55,
  VOLUME_TABULEIRO: 0.35,

  /* ----- Chat e torcida da mesa (online) ----- */
  /** Tamanho máximo de uma mensagem do chat e intervalo mínimo entre duas da mesma pessoa. */
  CHAT_MAX: 120,
  CHAT_INTERVALO_MS: 800,
  /** Quem assiste/espera pode torcer por um lado; depois espera isto para torcer de novo. */
  TORCIDA_INTERVALO_MS: 30000,

  /* ----- Apostas online (fichas 🪙) ----- */
  /** Valores oferecidos ao criar uma sala com aposta (por jogador). 0 = sem aposta. */
  APOSTAS: [0, 10, 25, 50, 100, 250, 500],
  /** Teto de segurança para o valor da aposta. */
  APOSTA_MAXIMA: 100000,

  /** Controles de tempo oferecidos (minutos+incremento em segundos). "livre" = sem relógio. */
  CONTROLES_TEMPO: ["1+0", "3+2", "5+0", "10+0", "10+5", "15+10", "livre"],
  TEMPO_PADRAO: "10+0",

  /* ----- Rede (Etapa 2) ----- */
  /** "auto" = Firebase se FIREBASE_CONFIG estiver preenchido, senão modo demonstração local (abas do mesmo navegador).
   *  "firebase" | "local" forçam um dos dois. */
  MODO_REDE: "auto",
  /** Tempo máximo para estabelecer o P2P (WebRTC) antes de cair no plano B (relay pelo Firebase). */
  TIMEOUT_P2P_MS: 8000,
  /** De quanto em quanto tempo o host atualiza "ultimoSinal" no lobby. */
  SINAL_LOBBY_MS: 10000,
  /** Salas sem sinal há mais que isso somem da lista. */
  SALA_INATIVA_MS: 30000,
  /** Intervalo do ping cliente→host (para medir latência). */
  PING_MS: 2000,
  /** Opções do PeerJS. Vazio = servidor público gratuito (0.peerjs.com). */
  PEERJS_OPCOES: {},
  /** Para testar o plano B: true força o relay pelo Firebase (ou use ?relay=1 na URL). */
  FORCAR_RELAY: false,

  /** Duração da animação de deslize das peças (ms). */
  ANIMACAO_MS: 260,
  /** Abaixo disso (ms) o relógio fica vermelho e pulsando. */
  TEMPO_CRITICO_MS: 10000,
};

/**
 * Cole aqui a configuração do seu app Web do Firebase
 * (Console do Firebase → Configurações do projeto → Seus apps → SDK).
 */
export const FIREBASE_CONFIG = {
  apiKey: "AIzaSyDC3GYqg5sHD3n5Se96t01HiWn7Pnq-uQM",
  authDomain: "chess-rpg-e326a.firebaseapp.com",
  databaseURL: "https://chess-rpg-e326a-default-rtdb.firebaseio.com",
  projectId: "chess-rpg-e326a",
  storageBucket: "chess-rpg-e326a.firebasestorage.app",
  messagingSenderId: "1077918319220",
  appId: "1:1077918319220:web:8b84107ca999e92d840721",
};
