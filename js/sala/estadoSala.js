/**
 * estadoSala.js — Formato do ESTADO DA SALA, replicado em todos os participantes.
 *
 * {
 *   versao,            inteiro; +1 a cada mudança publicada pelo host
 *   salaId, regras,    id da sala e da variante
 *   partida,           null | MotorPartida.serializar() = { regras, tempo, tabuleiro (serializado
 *                      pela variante), lances (histórico), relogio, resultado }
 *   mesa:        { brancas: id|null, pretas: id|null }
 *   fila:        [ids em ordem]            (usada a partir da Etapa 3)
 *   espectadores:[ids]
 *   participantes: { id: { nome, conectado } }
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
    espectadores: [],
    participantes: {},
    hostId,
    ordemSucessao: [],
    config,
    propostaEmpate: null,
    revanche: [],
  };
}

/** Ordem de quem assume se o host cair: mesa, depois fila, depois espectadores. */
export function calcularSucessao(e) {
  const ordem = [e.mesa.brancas, e.mesa.pretas, ...e.fila, ...e.espectadores];
  return [...new Set(ordem.filter((id) => id && id !== e.hostId && e.participantes[id]?.conectado))];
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

/** Ao receber estado da rede: ancora o relógio no horário LOCAL. */
export function ancorarRelogio(estado, agoraLocal = Date.now()) {
  if (estado?.partida?.relogio) estado.partida.relogio.marco = agoraLocal;
  return estado;
}

export function nomeDe(e, id) {
  return (id && e?.participantes?.[id]?.nome) || "—";
}
