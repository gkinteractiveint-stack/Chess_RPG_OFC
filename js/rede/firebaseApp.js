/**
 * firebaseApp.js — Carrega o SDK do Firebase UMA vez e entrega o app, o
 * banco e o login para quem precisar (salas online e perfil na nuvem).
 *
 * O SDK vem do CDN oficial (gstatic) e só é baixado na primeira chamada:
 * quem joga apenas local/bot e nunca entrou na conta não baixa nada.
 */
import { FIREBASE_CONFIG } from "../config.js";

const VERSAO = "13.4.0";
const CDN = `https://www.gstatic.com/firebasejs/${VERSAO}/`;

let carregando = null;

/**
 * @returns {Promise<{app, sdkDb, sdkAuth, db, auth}>}
 *   sdkDb / sdkAuth são os módulos (funções ref, set, signInWithPopup...);
 *   db / auth são as instâncias deste app.
 */
export function obterFirebase() {
  if (!carregando) {
    carregando = (async () => {
      const [sdkApp, sdkDb, sdkAuth] = await Promise.all([
        import(`${CDN}firebase-app.js`),
        import(`${CDN}firebase-database.js`),
        import(`${CDN}firebase-auth.js`),
      ]);
      const app = sdkApp.initializeApp(FIREBASE_CONFIG);
      const auth = sdkAuth.getAuth(app);
      // Espera o login salvo (conta Google de uma visita anterior) ser restaurado
      // antes de qualquer um decidir se precisa entrar como anônimo.
      await auth.authStateReady();
      return { app, sdkDb, sdkAuth, db: sdkDb.getDatabase(app), auth };
    })();
    carregando.catch(() => { carregando = null; }); // sem internet: tenta de novo depois
  }
  return carregando;
}

/** Garante algum login (as regras exigem auth != null): mantém a conta Google se houver. */
export async function garantirLogin() {
  const fb = await obterFirebase();
  if (!fb.auth.currentUser) await fb.sdkAuth.signInAnonymously(fb.auth);
  return fb;
}
