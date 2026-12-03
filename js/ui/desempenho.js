/**
 * desempenho.js — Qualidade dos gráficos para o jogo rodar liso em celular fraco.
 *
 *   iniciarDesempenho()          ao abrir o app
 *   modoGraficos() / definirModoGraficos("auto" | "leve" | "bonito")
 *
 * "leve" põe a classe .leve no <html>: o CSS tira desfoques (backdrop-filter),
 * sombras com filtro, a maior parte das partículas dos cenários e as animações
 * decorativas das peças. O jogo em si (movimentos, batalhas) continua igual.
 *
 * No "auto" o app mede os quadros por segundo de vez em quando (2 s a cada
 * ~12 s, só com a aba visível). Se o aparelho não aguentar ~40 fps duas vezes
 * seguidas, liga o leve sozinho e lembra disso por alguns dias, para a próxima
 * abertura já começar leve.
 */
const CHAVE = "xadrez.graficos";       // escolha da pessoa: auto | leve | bonito
const CHAVE_AUTO = "xadrez.graficos.auto"; // até quando o "auto" decidiu ficar leve (ms)
const LEMBRAR_MS = 3 * 24 * 3600 * 1000;
const FPS_MIN = 40;
const JANELA_MS = 2000;
const INTERVALO_MS = 12000;

const ler = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const gravar = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* ok */ } };

let temporizador = 0;
let ruins = 0;

export function modoGraficos() {
  const m = ler(CHAVE);
  return m === "leve" || m === "bonito" ? m : "auto";
}

function aplicar(leve) {
  document.documentElement.classList.toggle("leve", leve);
}

/** Aparelho claramente fraco pelo que o navegador informa (nem todos informam). */
function hardwareFraco() {
  const mem = navigator.deviceMemory, nucleos = navigator.hardwareConcurrency;
  return (mem != null && mem <= 2) || (nucleos != null && nucleos <= 2);
}

/** Mede os quadros por segundo durante JANELA_MS. null = medição inválida (aba escondida, travada longa). */
function medirFps() {
  return new Promise((ok) => {
    let quadros = 0, inicio = 0, antes = 0, valida = true;
    const passo = (t) => {
      if (!inicio) { inicio = antes = t; }
      else {
        quadros++;
        // trocou de aba / app em segundo plano: não conta. (Quadros lentos contam:
        // é justamente o celular fraco que tem quadros de 100–500 ms.)
        if (t - antes > 1500 || document.hidden) valida = false;
        antes = t;
      }
      if (t - inicio < JANELA_MS && valida) requestAnimationFrame(passo);
      else ok(valida ? (quadros * 1000) / (t - inicio) : null);
    };
    requestAnimationFrame(passo);
  });
}

function agendar(ms = INTERVALO_MS) {
  clearTimeout(temporizador);
  temporizador = setTimeout(async () => {
    if (modoGraficos() !== "auto" || document.documentElement.classList.contains("leve")) return;
    if (document.hidden) return agendar();
    const fps = await medirFps();
    if (fps != null) ruins = fps < FPS_MIN ? ruins + 1 : 0;
    if (ruins >= 2) {
      aplicar(true);
      gravar(CHAVE_AUTO, String(Date.now() + LEMBRAR_MS));
      console.info(`gráficos: modo leve ligado automaticamente (${fps?.toFixed(0)} fps)`);
      return;
    }
    // mede mais seguido enquanto suspeita, para decidir rápido
    agendar(ruins ? 1500 : INTERVALO_MS);
  }, ms);
}

export function iniciarDesempenho() {
  const modo = modoGraficos();
  if (modo === "leve") return aplicar(true);
  if (modo === "bonito") return aplicar(false);
  const lembrado = Number(ler(CHAVE_AUTO)) || 0;
  if (lembrado > Date.now() || hardwareFraco()) return aplicar(true);
  gravar(CHAVE_AUTO, null);
  aplicar(false);
  agendar(5000); // depois da intro/splash, que são pesadas de propósito
}

/** Escolha manual no perfil. */
export function definirModoGraficos(modo) {
  gravar(CHAVE, modo === "auto" ? null : modo);
  gravar(CHAVE_AUTO, null);
  ruins = 0;
  clearTimeout(temporizador);
  if (modo === "leve") aplicar(true);
  else if (modo === "bonito") aplicar(false);
  else { aplicar(hardwareFraco()); agendar(3000); }
}
