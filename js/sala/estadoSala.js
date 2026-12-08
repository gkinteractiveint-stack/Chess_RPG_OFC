/**
 * estadoSala.js — Formato do ESTADO DA SALA, replicado em todos os participantes.
 *
 * {
 *   versao,            inteiro; +1 a cada mudança publicada pelo host
 *   salaId, regras,    id da sala e da variante
 *   partida,           null | MotorPartida.serializar() = { regras, tempo, tabuleiro (serializado
 *                      pela variante), lances (histórico), relogio, resultado }
 *   mesa:        { brancas: id|null, pretas: id|null }
 *   fila:        [ids em ordem]            quem espera para jogar (máx. config.vagasFila)
 *   chamada:     null | { id, cor, n, prazoMs, restanteMs }
 *                o 1º da fila foi chamado para o assento "cor" e tem restanteMs para
 *                aceitar ("Sua vez! Sentar?"). n identifica a chamada (para não
 *                reabrir o aviso). restanteMs é ancorado no relógio local, como o relógio.
 *   espectadores:[ids]                     quem só assiste (mesa, fila e espectadores
 *                                          são papéis exclusivos: cada id está em um só)
 *   participantes: { id: { nome, conectado, moedas, bot?, tiro? } }   moedas = fichas que a pessoa declarou ter;
 *                bot = jogador simulado das mesas com bot (botsMesa.js), tiro = nível dele no tiroteio
 *   aposta:      null | { valor, n, brancas, pretas }   sala com aposta: fichas de CADA jogador
 *                na partida n (quem estava sentado quando ela começou). Vencedor leva 2×valor;
 *                empate (afogamento incluso) devolve valor a cada um.
 *   hostId,
 *   ordemSucessao: [ids]  mesa → fila → espectadores (migração de host, Etapa 4)
 *   config:      { nome, variante, tempo, privada, vagasFila, permiteEspectadores, rotacao }
 *   propostaEmpate: "brancas" | "pretas" | null   quem propôs
 *   revanche:    [ids que pediram revanche]
 * }
 *
 * Relógio na rede: o host manda os MILISSEGUNDOS RESTANTES no instante do envio;
 * quem recebe grava "marco = agora local". Assim relógios de computadores
 * diferentes (que nunca batem) não importam — só a latência, que é pequena.
 */
export function criarEstadoSala({ salaId, config, hostId }) {
  return {
    versao: 1,
    salaId,
    regras: config.variante,
    partida: null,
    mesa: { brancas: null, pretas: null },
    fila: [],
    chamada: null,
    espectadores: [],
    participantes: {},
    hostId,
    ordemSucessao: [],
    config,
    propostaEmpate: null,
    revanche: [],
    aposta: null,
  };
}

/** Ordem de quem assume se o host cair: mesa, depois fila, depois espectadores. */
export function calcularSucessao(e) {
  const ordem = [e.mesa.brancas, e.mesa.pretas, ...e.fila, ...e.espectadores];
  return [...new Set(ordem.filter((id) => id && id !== e.hostId && e.participantes[id]?.conectado && !e.participantes[id]?.bot))];
}

export function corDe(e, id) {
  if (!e || !id) return null;
  if (e.mesa.brancas === id) return "brancas";
  if (e.mesa.pretas === id) return "pretas";
  return null;
}

/** Campos de 1º nível que mudaram (comparação por JSON). */
export function diffCampos(antigo, novo) {
  const campos = {};
  for (const k of Object.keys(novo)) {
    if (k === "versao") continue;
    if (!antigo || JSON.stringify(antigo[k]) !== JSON.stringify(novo[k])) campos[k] = novo[k];
  }
  return campos;
}

/**
 * Ao receber estado da rede: ancora os "tempos restantes" no horário LOCAL.
 * Só ancora os campos que acabaram de chegar (campos = null → estado completo):
 * reancorar um relógio que NÃO foi reenviado o faria "voltar no tempo".
 */
export function ancorarRelogio(estado, campos = null, agoraLocal = Date.now()) {
  if ((!campos || "partida" in campos) && estado?.partida?.relogio) estado.partida.relogio.marco = agoraLocal;
  if ((!campos || "chamada" in campos) && estado?.chamada) estado.chamada.marco = agoraLocal;
  return estado;
}

/** Milissegundos que ainda restam para o chamado responder (no relógio local). */
export function restanteChamada(chamada, agoraLocal = Date.now()) {
  if (!chamada) return 0;
  return Math.max(0, chamada.restanteMs - (agoraLocal - (chamada.marco ?? agoraLocal)));
}

/** Posição (1, 2, 3…) do id na fila, ou 0 se não estiver nela. */
export function posicaoNaFila(e, id) {
  return (e?.fila?.indexOf(id) ?? -1) + 1;
}

/** Chave única da aposta da partida atual (a mesma em todos os aparelhos). */
export function chaveAposta(e) {
  return e?.aposta ? `aposta:${e.salaId}:${e.hostId}:${e.aposta.n}` : null;
}

export function nomeDe(e, id) {
  return (id && e?.participantes?.[id]?.nome) || "—";
}
