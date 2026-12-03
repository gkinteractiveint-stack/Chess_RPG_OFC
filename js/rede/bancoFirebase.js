/**
 * bancoFirebase.js — Implementação da interface de banco (ver banco.js) com o
 * Firebase Realtime Database + login anônimo.
 *
 * O SDK é carregado do CDN oficial (gstatic) só quando o modo online é aberto:
 * quem joga apenas local/bot nunca baixa o Firebase.
 */
import { FIREBASE_CONFIG } from "../config.js";

const VERSAO = "13.4.0";
const CDN = `https://www.gstatic.com/firebasejs/${VERSAO}/`;

export class BancoFirebase {
  constructor() {
    this.tipo = "firebase";
    this.offset = 0;
  }

  async iniciar() {
    const [appSdk, db, auth] = await Promise.all([
      import(`${CDN}firebase-app.js`),
      import(`${CDN}firebase-database.js`),
      import(`${CDN}firebase-auth.js`),
    ]);
    this.sdk = db;
    const app = appSdk.initializeApp(FIREBASE_CONFIG);
    // Login anônimo: sem cadastro, mas as regras de segurança podem exigir auth != null.
    await auth.signInAnonymously(auth.getAuth(app));
    this.db = db.getDatabase(app);
    // Diferença entre o relógio deste computador e o do servidor.
    db.onValue(db.ref(this.db, ".info/serverTimeOffset"), (s) => { this.offset = s.val() || 0; });
  }

  ref(c) { return this.sdk.ref(this.db, c); }
  agora() { return Date.now() + this.offset; }

  async ler(c) { return (await this.sdk.get(this.ref(c))).val(); }
  gravar(c, v) { return this.sdk.set(this.ref(c), v); }
  atualizar(c, v) { return this.sdk.update(this.ref(c), v); }
  remover(c) { return this.sdk.remove(this.ref(c)); }

  async empurrar(c, v) {
    const r = this.sdk.push(this.ref(c));
    await this.sdk.set(r, v);
    return r.key;
  }

  ouvir(c, cb) {
    return this.sdk.onValue(this.ref(c), (s) => cb(s.val()), (e) => console.warn("ouvir", c, e));
  }

  ouvirFilhos(c, cb) {
    return this.sdk.onChildAdded(this.ref(c), (s) => cb(s.key, s.val()), (e) => console.warn("ouvirFilhos", c, e));
  }

  aoDesconectar(c, { acao, valor }) {
    const od = this.sdk.onDisconnect(this.ref(c));
    if (acao === "remover") return od.remove();
    if (acao === "gravar") return od.set(valor);
    return od.update(valor);
  }

  cancelarAoDesconectar(c) { return this.sdk.onDisconnect(this.ref(c)).cancel(); }

  async transacao(c, fn) {
    const r = await this.sdk.runTransaction(this.ref(c), fn);
    return { confirmada: r.committed, valor: r.snapshot.val() };
  }
}
