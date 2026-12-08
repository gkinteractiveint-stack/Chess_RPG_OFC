/**
 * protocolo.js — Todas as mensagens trocadas entre participantes e host (JSON).
 *
 * Topologia estrela: TODO participante fala só com o host; o host é a autoridade.
 * O mesmo protocolo vale para P2P (PeerJS), relay (Firebase) e o loopback do
 * próprio host — a lógica do jogo nunca sabe por qual caminho a mensagem veio.
 *
 * ─── participante → host ───────────────────────────────────────────────
 *  hello            { id, nome, moedas }         primeira mensagem; id persiste na aba
 *  saldo            { moedas }                   fichas na carteira mudaram (salas com aposta)
 *  pedirEstado      {}                           pulei uma versão: me mande tudo
 *  ping             { t }                        medição de latência (host responde pong)
 *  sentar           { cor? }                     ocupar assento livre ("brancas"/"pretas")
 *  levantar         {}                           liberar assento (fora de partida)
 *  jogada           { jogada:{de,para,promocao?}, versao }   intenção de lance
 *  desistir         {}
 *  proporEmpate     {}
 *  responderEmpate  { aceito: bool }
 *  revanche         {}                           pede nova partida, cores invertidas
 *                                                (só quando ninguém espera na fila)
 *  chat             { texto }                    opcional
 *  entrarFila       {}                           entra no fim da fila (ou senta direto se
 *                                                houver assento livre e fila vazia)
 *  sairFila         {}                           sai da fila e volta a assistir
 *  aceitarAssento   { aceito: bool }             resposta à "chamada"
 *  heartbeat        { t }                        (Etapa 4) resposta ao heartbeat do host
 *  responder        { resposta }                 Xadrez RPG: decisão de confronto
 *                                                ({confrontar}) ou ação na batalha
 *                                                ({tipo, alvo?}); o host valida no motor
 *  tt               { d, k, ... }                Chess TPS: tiroteio ao vivo (ver dueloSala.js)
 *  torcida          { cor }                      quem não está jogando torce por um lado
 *                                                (o host aceita 1 vez a cada 30 s por pessoa)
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
 *  chamada          { prazoMs, cor }             "Sua vez! Sentar?" (o estado também traz
 *                                                o campo chamada, que é o que vale)
 *  heartbeat        { t }                        (Etapa 4)
 *  novoHost         { hostId, hostPeerId }       (Etapa 4)
 *  tt               { d, k, ... }                Chess TPS: começo/fim do tiroteio e o que
 *                                                o adversário fez (ver dueloSala.js)
 *  torcida          { de, nome, cor }            alguém torceu: confete de folhas na cor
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
  RESPONDER: "responder",
  SALDO: "saldo",
  TT: "tt",
  TORCIDA: "torcida",
});

/** Limpa textos vindos da rede (nomes, chat): nunca confie no outro lado. */
export function limparTexto(t, max = 20) {
  return String(t ?? "").replace(/[\u0000-\u001f]/g, "").trim().slice(0, max);
}
