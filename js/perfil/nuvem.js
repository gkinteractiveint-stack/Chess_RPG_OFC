/**
 * nuvem.js — Perfil salvo na nuvem com a conta Google (Firebase Auth +
 * Realtime Database em perfis/<uid>).
 *
 *   iniciarNuvem()      ao abrir o app: se a pessoa já entrou antes, reconecta sozinho
 *   entrarComGoogle()   botão do perfil
 *   sairDaConta()
 *   estadoNuvem() / aoMudarNuvem(fn)   para a interface mostrar "☁ salvo" etc.
 *
 * Como funciona:
 *   • O aparelho continua sendo a fonte do dia a dia (localStorage): o jogo
 *     funciona sem internet. Cada salvamento é enviado para a nuvem.
 *   • Ao entrar: se a conta não existe, ela nasce com o progresso do aparelho;
 *     se existe e o aparelho tinha progresso de visitante, os dois são somados;
 *     se o aparelho já era desta conta, vence o mais novo (atualizadoEm).
 *   • Outro aparelho jogou enquanto este estava aberto? A versão mais nova
 *     chega sozinha (ouvinte do banco).
 */
import { firebaseConfigurado } from "../rede/banco.js";
import {
  obterPerfil, normalizarPerfil, substituirPerfil, mesclarPerfis, perfilVisitante,
  definirSincronizador, definirRelogio,
} from "./perfil.js";

const MARCA = "xadrez.conta"; // "1" = este aparelho entrou numa conta Google
const ESPERA_ENVIO = 700;     // junta salvamentos seguidos num envio só

const marca = {
  ler() { try { return localStorage.getItem(MARCA) === "1"; } catch { return false; } },
  gravar(sim) { try { sim ? localStorage.setItem(MARCA, "1") : localStorage.removeItem(MARCA); } catch { /* ok */ } },
};

/** @type {{estado:"indisponivel"|"visitante"|"conectando"|"conectado"|"offline", nome?:string, foto?:string}} */
let estado = { estado: firebaseConfigurado() ? "visitante" : "indisponivel" };
const ouvintes = new Set();
let fb = null;          // { sdkDb, sdkAuth, db, auth } do firebaseApp.js
let uid = "";
let pararOuvir = null;
let temporizador = 0;

function mudar(novo) {
  estado = { ...novo };
  for (const fn of ouvintes) { try { fn(estadoNuvem()); } catch (e) { console.error(e); } }
}

export function estadoNuvem() { return { ...estado }; }
export function aoMudarNuvem(fn) { ouvintes.add(fn); return () => ouvintes.delete(fn); }

async function carregarFirebase() {
  if (!fb) {
    fb = await (await import("../rede/firebaseApp.js")).obterFirebase();
    // relógio do servidor: aparelhos com a hora errada não estragam o "mais novo vence"
    let offset = 0;
    fb.sdkDb.onValue(fb.sdkDb.ref(fb.db, ".info/serverTimeOffset"), (s) => { offset = s.val() || 0; });
    definirRelogio(() => Date.now() + offset);
  }
  return fb;
}

/** O banco não aceita undefined; JSON tira esses campos. */
const limpo = (p) => JSON.parse(JSON.stringify(p));

/** Espera no máximo ms: sem internet, get() pode ficar pendurado. */
function comLimite(promessa, ms) {
  return Promise.race([promessa, new Promise((_, rej) => setTimeout(() => rej(new Error("tempo esgotado")), ms))]);
}

/** Ao abrir o app. Só baixa o Firebase se a pessoa já tinha entrado na conta. */
export async function iniciarNuvem() {
  if (!firebaseConfigurado() || !marca.ler()) return;
  mudar({ estado: "conectando" });
  try {
    await carregarFirebase();
    const u = fb.auth.currentUser;
    if (!u || u.isAnonymous) { marca.gravar(false); mudar({ estado: "visitante" }); return; }
    await sincronizarConta(u);
  } catch (e) {
    console.warn("nuvem: sem conexão agora", e);
    ficarOffline();
  }
}

function ficarOffline() {
  mudar({ ...estado, estado: "offline" });
  // volta sozinho quando a internet voltar
  window.addEventListener("online", () => { if (estado.estado === "offline") iniciarNuvem(); }, { once: true });
}

/**
 * Abre a janela do Google.
 * @returns {Promise<{ok:true, juntou:boolean}|{erro:string}|{cancelado:true}>}
 */
export async function entrarComGoogle() {
  if (!firebaseConfigurado()) return { erro: "A nuvem não está configurada neste jogo." };
  const antes = estado;
  mudar({ estado: "conectando" });
  try {
    await carregarFirebase();
    const user = loginNativo() ? await entrarGoogleNativo() : await entrarGooglePopup();
    marca.gravar(true);
    const juntou = await sincronizarConta(user);
    return { ok: true, juntou };
  } catch (e) {
    mudar(antes.estado === "conectando" ? { estado: "visitante" } : antes);
    const cod = e?.code || "";
    if (cod === "auth/popup-closed-by-user" || cod === "auth/cancelled-popup-request") return { cancelado: true };
    if (cod === "auth/popup-blocked") return { erro: "O navegador bloqueou a janela do Google. Permita pop-ups para este site e tente de novo." };
    if (cod === "auth/unauthorized-domain") return { erro: "Este endereço ainda não foi autorizado no Firebase (Domínios autorizados)." };
    if (cod === "auth/network-request-failed" || !navigator.onLine) return { erro: "Sem internet. Tente de novo quando a conexão voltar." };
    if (cod === "auth/nativo") return { erro: "O Android não conseguiu entrar com o Google. Confira se o app está cadastrado no Firebase (SHA-1) e tente de novo." };
    console.error("nuvem: erro ao entrar", e);
    return { erro: "Não deu para entrar agora. Tente de novo." };
  }
}

/**
 * No app Android o Google não deixa logar dentro da WebView (popup bloqueado).
 * Lá quem abre a escolha de conta é o Android (plugin @capacitor-firebase/authentication,
 * com skipNativeAuth: só devolve o token) e o token entra no MESMO Firebase JS
 * que o site usa: perfis, salas e regras continuam iguais nos dois.
 */
const loginNativo = () => (globalThis.Capacitor?.isNativePlatform?.() ? globalThis.Capacitor.Plugins?.FirebaseAuthentication : null);

async function entrarGooglePopup() {
  const provedor = new fb.sdkAuth.GoogleAuthProvider();
  provedor.setCustomParameters({ prompt: "select_account" });
  return (await fb.sdkAuth.signInWithPopup(fb.auth, provedor)).user;
}

async function entrarGoogleNativo() {
  let r;
  try {
    r = await loginNativo().signInWithGoogle();
  } catch (e) {
    const msg = String(e?.message || e);
    // o jogador fechou a janela de contas
    if (/cancel/i.test(msg)) throw Object.assign(new Error(msg), { code: "auth/popup-closed-by-user" });
    console.error("nuvem: login nativo", e);
    throw Object.assign(new Error(msg), { code: "auth/nativo" });
  }
  const idToken = r?.credential?.idToken;
  if (!idToken) throw Object.assign(new Error("sem idToken"), { code: "auth/nativo" });
  const cred = fb.sdkAuth.GoogleAuthProvider.credential(idToken);
  return (await fb.sdkAuth.signInWithCredential(fb.auth, cred)).user;
}

/**
 * Junta o perfil do aparelho com o da conta e liga o envio automático.
 * Exportada para os testes. @returns {Promise<boolean>} true se somou progresso de visitante
 */
export async function sincronizarConta(user) {
  mudar({ estado: "conectando", nome: user.displayName || "", foto: user.photoURL || "" });
  const { sdkDb, db } = await carregarFirebase();
  const ref = sdkDb.ref(db, `perfis/${user.uid}`);
  const remoto = normalizarPerfil((await comLimite(sdkDb.get(ref), 10000)).val());
  const local = obterPerfil();
  let final, juntou = false;

  if (!remoto) final = local;                         // conta nova: nasce com o progresso daqui
  else if (local.contaUid === user.uid)               // mesmo dono: vence o mais novo
    final = (local.atualizadoEm || 0) > (remoto.atualizadoEm || 0) ? local : remoto;
  else if (!local.contaUid) {                         // visitante entrando numa conta existente
    final = mesclarPerfis(remoto, local);
    juntou = local.stats.partidas > 0 || local.moedas > (local.bonusInicial || 0) || local.possui.length > remoto.possui.length;
  } else final = remoto;                              // perfil de outra conta: assume a desta

  // perfil novo vai para a nuvem já (com carimbo novo); igual ao remoto não precisa reenviar
  const igualAoRemoto = Boolean(remoto) && final === remoto && remoto.contaUid === user.uid;
  final = { ...final, contaUid: user.uid };
  uid = user.uid;
  substituirPerfil(final, { daNuvem: !!igualAoRemoto });
  if (!igualAoRemoto) await comLimite(sdkDb.set(ref, limpo(obterPerfil())), 10000);

  definirSincronizador(agendarEnvio);
  pararOuvir?.();
  pararOuvir = sdkDb.onValue(ref, (s) => {
    const p = normalizarPerfil(s.val());
    // outro aparelho salvou algo mais novo: traz para cá
    if (p && p.contaUid === uid && (p.atualizadoEm || 0) > (obterPerfil().atualizadoEm || 0)) substituirPerfil(p, { daNuvem: true });
  }, (e) => console.warn("nuvem: ouvinte", e));
  mudar({ estado: "conectado", nome: user.displayName || "", foto: user.photoURL || "" });
  return juntou;
}

function agendarEnvio() {
  clearTimeout(temporizador);
  temporizador = setTimeout(enviar, ESPERA_ENVIO);
}

async function enviar() {
  if (!fb || !uid) return;
  const p = obterPerfil();
  if (p.contaUid !== uid) return;
  try {
    // set() fica na fila do SDK se a internet cair e sobe quando voltar
    await fb.sdkDb.set(fb.sdkDb.ref(fb.db, `perfis/${uid}`), limpo(p));
    if (estado.estado !== "conectado") mudar({ ...estado, estado: "conectado" });
  } catch (e) {
    console.warn("nuvem: falha ao enviar", e);
  }
}

/** Sai da conta: o progresso continua na nuvem; o aparelho volta a ser visitante. */
export async function sairDaConta() {
  clearTimeout(temporizador);
  if (uid) await enviar(); // não perde o último salvamento
  definirSincronizador(null);
  pararOuvir?.(); pararOuvir = null;
  uid = "";
  marca.gravar(false);
  try {
    await fb.sdkAuth.signOut(fb.auth);
    // no app, esquece também a conta escolhida no Android (senão entra direto nela de novo)
    await loginNativo()?.signOut().catch(() => {});
    // as salas online exigem algum login: volta ao anônimo
    fb.sdkAuth.signInAnonymously(fb.auth).catch(() => {});
  } catch (e) { console.warn("nuvem: sair", e); }
  substituirPerfil(perfilVisitante());
  mudar({ estado: "visitante" });
}
