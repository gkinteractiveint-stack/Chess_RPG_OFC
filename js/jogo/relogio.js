/**
 * relogio.js — Relógio de xadrez como DADOS PUROS + funções.
 *
 * Por que objeto simples e não classe? Porque o relógio faz parte do estado
 * replicado da sala: precisa virar JSON, ir pela rede e ser restaurado por um
 * novo host na migração. Toda função devolve um objeto NOVO (sem mutação).
 *
 * Formato:
 *   { inicialMs, incrementoMs, brancas, pretas, vezDe, iniciado, rodando, marco }
 *   - brancas/pretas: ms restantes no momento "marco"
 *   - marco: instante (Date.now() de quem controla) em que a vez atual começou a contar
 *   - livre: inicialMs === null → sem limite de tempo
 */

/** "10+5" → { inicialMs: 600000, incrementoMs: 5000 }; "livre" → sem relógio. */
export function interpretarTempo(texto) {
  if (!texto || texto === "livre") return { inicialMs: null, incrementoMs: 0 };
  const [min, inc] = String(texto).split("+").map(Number);
  return { inicialMs: Math.round((min || 0) * 60000), incrementoMs: Math.round((inc || 0) * 1000) };
}

export function criarRelogio(texto) {
  const { inicialMs, incrementoMs } = interpretarTempo(texto);
  return {
    inicialMs, incrementoMs,
    brancas: inicialMs, pretas: inicialMs,
    vezDe: "brancas", iniciado: false, rodando: false, marco: 0,
  };
}

export const relogioLivre = (r) => r.inicialMs === null;

/** Tempo restante de uma cor no instante "agora" (Infinity se livre). */
export function restante(r, cor, agora) {
  if (relogioLivre(r)) return Infinity;
  const base = r[cor];
  if (r.rodando && r.vezDe === cor) return Math.max(0, base - (agora - r.marco));
  return base;
}

/**
 * Chamada depois que "cor" fez um lance.
 * O relógio só começa a correr após o primeiro lance das brancas
 * (assim ninguém perde tempo enquanto a partida "acorda").
 */
export function aposLance(r, cor, agora) {
  const oposta = cor === "brancas" ? "pretas" : "brancas";
  if (relogioLivre(r)) return { ...r, vezDe: oposta, iniciado: true };
  if (!r.iniciado) return { ...r, vezDe: oposta, iniciado: true, rodando: true, marco: agora };
  const novo = { ...r };
  if (r.rodando) novo[cor] = Math.max(0, r[cor] - (agora - r.marco)) + r.incrementoMs;
  novo.vezDe = oposta;
  novo.marco = agora;
  return novo;
}

/** Congela o relógio (desconexão de jogador, fim de partida). */
export function pausar(r, agora) {
  if (!r.rodando || relogioLivre(r)) return { ...r, rodando: false };
  const novo = { ...r, rodando: false };
  novo[r.vezDe] = restante(r, r.vezDe, agora);
  return novo;
}

/** Volta a contar de onde parou (só se a partida já tinha começado). */
export function retomar(r, agora) {
  if (!r.iniciado || relogioLivre(r)) return r;
  return { ...r, rodando: true, marco: agora };
}

/** Devolve a cor cujo tempo zerou, ou null. */
export function corSemTempo(r, agora) {
  if (!r.rodando || relogioLivre(r)) return null;
  return restante(r, r.vezDe, agora) <= 0 ? r.vezDe : null;
}

/** "mm:ss" (ou "s.d" abaixo de 10 s, como nos sites de xadrez). */
export function formatarTempo(ms) {
  if (ms === Infinity) return "∞";
  const total = Math.max(0, ms);
  if (total < 10000) return (Math.floor(total / 100) / 10).toFixed(1);
  const s = Math.ceil(total / 1000);
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, "0")}`;
}
