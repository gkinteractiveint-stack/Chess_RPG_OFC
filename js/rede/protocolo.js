/**
 * protocolo.js — Todas as mensagens trocadas entre participantes e host (JSON).
 *
 * Topologia estrela: TODO participante fala só com o host; o host é a autoridade.
 * O mesmo protocolo vale para P2P (PeerJS), relay (Firebase) e o loopback do
 * próprio host — a lógica do jogo nunca sabe por qual caminho a mensagem veio.
 *
 * ─── participante → host ───────────────────────────────────────────────
 *  hello            { id, nome }                 primeira mensagem; id persiste na aba
 *  pedirEstado      {}                           pulei uma versão: me mande tudo
 *  ping             { t }                        medição de latência (host responde pong)
 *  sentar           { cor? }                     ocupar assento livre ("brancas"/"pretas")
 *  levantar         {}                           liberar assento (fora de partida)
 *  jogada           { jogada:{de,para,promocao?}, versao }   intenção de lance
 *  desistir         {}
 *  proporEmpate     {}
 *  responderEmpate  { aceito: bool }
 *  revanche         {}                           (Etapa 2) pede nova partida, cores invertidas
 *  chat             { texto }                    opcional
 *  entrarFila       {}                           (Etapa 3)
 *  sairFila         {}                           (Etapa 3)
 *  aceitarAssento   { aceito: bool }             (Etapa 3) resposta à "chamada"
 *  heartbeat        { t }                        (Etapa 4) resposta ao heartbeat do host
 *
 * ─── host → participante(s) ────────────────────────────────────────────
 *  estadoCompleto   { estado }                   estado inteiro da sala (ver estadoSala.js)
 *  estadoDelta      { versao, base, campos }     só os campos de 1º nível que mudaram;
 *                                                aplica se base === minha versão, senão pedirEstado
 *  jogadaRejeitada  { motivo, versao }           desfaça o lance otimista
 *  pong             { t }
 *  aviso            { texto, nivel }             vira toast ("Fulano entrou", ...)
 *  chat             { de, nome, texto }
 *  recusado         { motivo }                   sala cheia etc.; o host fecha a conexão
 *  chamada          { prazoMs }                  (Etapa 3) "Sua vez! Sentar?"
 *  heartbeat        { t }                        (Etapa 4)
 *  novoHost         { hostId, hostPeerId }       (Etapa 4)
 */

export const MSG = Object.freeze({
  HELLO: "hello",
  PEDIR_ESTADO: "pedirEstado",
  PING: "ping",
  PONG: "pong",
  SENTAR: "sentar",
  LEVANTAR: "levantar",
  JOGADA: "jogada",
  JOGADA_REJEITADA: "jogadaRejeitada",
  DESISTIR: "desistir",
  PROPOR_EMPATE: "proporEmpate",
  RESPONDER_EMPATE: "responderEmpate",
  REVANCHE: "revanche",
  CHAT: "chat",
  ESTADO_COMPLETO: "estadoCompleto",
  ESTADO_DELTA: "estadoDelta",
  AVISO: "aviso",
  RECUSADO: "recusado",
  ENTRAR_FILA: "entrarFila",
  SAIR_FILA: "sairFila",
  CHAMADA: "chamada",
  ACEITAR_ASSENTO: "aceitarAssento",
  HEARTBEAT: "heartbeat",
  NOVO_HOST: "novoHost",
});

/** Limpa textos vindos da rede (nomes, chat): nunca confie no outro lado. */
export function limparTexto(t, max = 20) {
  return String(t ?? "").replace(/[\u0000-\u001f]/g, "").trim().slice(0, max);
}
