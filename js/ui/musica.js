/**
 * musica.js — Música da batalha (os MP3 de assets/musica).
 *
 * Cada faixa tem duas partes: a música de combate e, no final do arquivo, a
 * fanfarra. Enquanto a luta dura, a música toca e, ao chegar perto da
 * fanfarra, volta para o ponto "loop" (assim uma luta longa nunca termina a
 * música antes da hora). Quando a luta acaba, pulamos direto para a fanfarra.
 * Os segundos de cada faixa ficam em CONFIG.MUSICA_BATALHA.
 *
 * Música do tabuleiro (calma): toca em loop enquanto a partida está no
 * tabuleiro; quando a batalha começa ela pausa, e volta (de onde parou)
 * quando a luta termina e o tabuleiro reaparece.
 *
 * Respeita o botão de mudo (som.js) a qualquer momento.
 */
import { CONFIG } from "../config.js";
import { estaMudo } from "./som.js";

const cache = {};   // tipo → HTMLAudioElement (um por faixa)
const urls = {};    // tipo → blob: URL do arquivo já baixado inteiro
const baixando = {};
let atual = null;   // { audio, faixa, fanfarra, vigia }

function faixa(tipo) {
  if (tipo === "calma") return { src: CONFIG.MUSICA_TABULEIRO };
  return CONFIG.MUSICA_BATALHA[tipo] || CONFIG.MUSICA_BATALHA.normal;
}

/**
 * Baixa o MP3 inteiro para a memória. Assim pular para a fanfarra funciona em
 * qualquer servidor — até nos que não aceitam ler "pedaços" do arquivo (sem
 * isso o navegador não consegue saltar no tempo e a música recomeçaria).
 */
function baixar(tipo) {
  if (!baixando[tipo]) {
    baixando[tipo] = fetch(faixa(tipo).src)
      .then((r) => (r.ok ? r.blob() : null))
      .then((b) => {
        if (!b) return;
        urls[tipo] = URL.createObjectURL(b);
        const a = cache[tipo];
        if (a && a.paused) a.src = urls[tipo]; // troca só se não estiver tocando
      })
      .catch(() => { /* sem rede: usa o arquivo direto */ });
  }
  return baixando[tipo];
}

function audioDe(tipo) {
  if (!cache[tipo]) {
    const a = new Audio(urls[tipo] || faixa(tipo).src);
    a.preload = "auto";
    cache[tipo] = a;
  }
  const a = cache[tipo];
  if (urls[tipo] && a.src !== urls[tipo] && a.paused) a.src = urls[tipo];
  return a;
}

/** Começa a baixar as faixas de batalha (chame quando uma partida RPG ou TPS começar). */
export function precarregarMusica(tps = false) {
  try {
    if (tps) baixar("tps");
    else { baixar("normal"); baixar("rei"); }
  } catch { /* sem áudio */ }
}

/* ------------------------------------------------ música do tabuleiro */
let calma = null;        // { audio, vigia } enquanto deveria estar tocando
let calmaPausada = false; // pausada por causa da batalha

/** Começa (ou retoma) a música calma do tabuleiro, em loop. */
export function tocarMusicaTabuleiro() {
  if (!CONFIG.MUSICA_TABULEIRO) return;
  calmaPausada = false;
  let audio;
  try { baixar("calma"); audio = audioDe("calma"); } catch { return; }
  audio.loop = true;
  if (!calma) {
    calma = { audio, vigia: setInterval(() => { audio.muted = estaMudo(); }, 200) };
  }
  if (!audio.paused && audio.volume > 0.01 && !audio._rampa) return;
  audio.muted = estaMudo();
  if (audio.paused) audio.volume = 0;
  audio.play().catch(() => { /* bloqueado até o primeiro toque: tenta de novo no próximo gesto */
    window.addEventListener("pointerdown", () => { if (calma && !calmaPausada) audio.play().catch(() => {}); }, { once: true });
  });
  rampa(audio, CONFIG.VOLUME_TABULEIRO, 1200);
}

/** Pausa a música do tabuleiro (batalha começando) — guarda o ponto onde parou. */
function pausarMusicaTabuleiro(ms = 400) {
  if (!calma) return;
  calmaPausada = true;
  const a = calma.audio;
  rampa(a, 0, ms).then(() => { if (calmaPausada) a.pause(); });
}

/** Desliga a música do tabuleiro (saiu da partida). */
export function pararMusicaTabuleiro(ms = 700) {
  if (!calma) return;
  const { audio, vigia } = calma;
  calma = null;
  clearInterval(vigia);
  rampa(audio, 0, ms).then(() => { if (!calma) { audio.pause(); audio.currentTime = 0; } });
}

/** Sobe/desce o volume suavemente. */
function rampa(audio, alvo, ms) {
  return new Promise((ok) => {
    clearInterval(audio._rampa);
    const inicio = audio.volume, t0 = performance.now();
    audio._rampa = setInterval(() => {
      const k = Math.min(1, (performance.now() - t0) / ms);
      audio.volume = Math.max(0, Math.min(1, inicio + (alvo - inicio) * k));
      if (k >= 1) { clearInterval(audio._rampa); ok(); }
    }, 30);
  });
}

/** Toca a música de batalha ("normal", "rei" ou "tps") do começo. */
export function tocarBatalha(tipo = "normal") {
  pararMusica(0);
  pausarMusicaTabuleiro();
  let audio;
  try { audio = audioDe(tipo); } catch { return; }
  const f = faixa(tipo);
  clearInterval(audio._rampa);
  audio.currentTime = 0;
  audio.volume = CONFIG.VOLUME_MUSICA;
  audio.muted = estaMudo();
  const estado = { audio, faixa: f, fanfarra: false };
  // Vigia: mudo ao vivo + volta para o loop antes da fanfarra.
  estado.vigia = setInterval(() => {
    audio.muted = estaMudo();
    if (!estado.fanfarra && audio.currentTime >= f.fanfare - 0.12) audio.currentTime = f.loop || 0;
  }, 50);
  atual = estado;
  audio.play().catch(() => { /* navegador bloqueou: segue sem música */ });
}

/**
 * A luta acabou: pula para a fanfarra (com um corte suave).
 * @returns {Promise<void>} resolve quando a fanfarra termina (ou logo, se não houver música)
 */
export async function tocarFanfarra() {
  const e = atual;
  if (!e) return;
  e.fanfarra = true;
  const a = e.audio, f = e.faixa;
  await rampa(a, 0, 120);
  if (atual !== e) return;
  a.currentTime = f.fanfare;
  a.play().catch(() => {});
  await rampa(a, CONFIG.VOLUME_MUSICA, 80);
  const fim = f.fim || a.duration || f.fanfare + 6;
  await new Promise((ok) => {
    let pronto = false;
    const terminar = () => {
      if (pronto) return;
      pronto = true;
      clearInterval(olho); clearTimeout(garantia);
      a.removeEventListener("ended", terminar);
      ok();
    };
    // termina quando o som da fanfarra acaba (sem esperar o silêncio do arquivo)
    const olho = setInterval(() => { if (atual !== e || a.currentTime >= fim - 0.15) terminar(); }, 50);
    a.addEventListener("ended", terminar);
    // garantia: se o navegador não tocar, não fica esperando para sempre
    const garantia = setTimeout(terminar, (fim - f.fanfare) * 1000 + 800);
  });
}

/** Para a música (com fade). */
export function pararMusica(fadeMs = 600) {
  const e = atual;
  if (!e) return;
  atual = null;
  clearInterval(e.vigia);
  if (!fadeMs) { e.audio.pause(); return; }
  rampa(e.audio, 0, fadeMs).then(() => { if (atual?.audio !== e.audio) e.audio.pause(); });
}
