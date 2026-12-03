# Configurando o Firebase (grátis, ~10 minutos)

Sem Firebase o jogo funciona em **modo demonstração**: as salas só existem entre
abas do mesmo navegador. Com o Firebase, qualquer pessoa na internet entra nas salas.

O Firebase faz só três coisas aqui: **lista de salas**, **presença** (a sala some
se o host fechar a aba) e o **plano B** de conexão. As partidas em si correm
P2P (WebRTC) entre os navegadores, então o consumo do plano gratuito é baixo.

## 1. Criar o projeto
1. Acesse <https://console.firebase.google.com> e entre com uma conta Google.
2. **Adicionar projeto** → dê um nome (ex.: `chessnr`) → pode **desativar o Google Analytics** → **Criar projeto**.

## 2. Ativar o login anônimo
O jogo não pede cadastro, mas faz um login anônimo invisível para que as regras
de segurança possam exigir `auth != null` (bloqueia robôs que não usam o SDK).
1. Menu lateral **Criação → Authentication** → **Vamos começar**.
2. Aba **Método de login** → **Anônimo** → ative → **Salvar**.
3. Aba **Configurações → Domínios autorizados**: `localhost` já vem na lista.
   Quando publicar o jogo, adicione o seu domínio (ex.: `seunome.github.io`).
   Para testar em `http://127.0.0.1:5173`, adicione também `127.0.0.1`.

## 3. Criar o Realtime Database
1. **Criação → Realtime Database** → **Criar banco de dados**.
2. Escolha a localização (ex.: `us-central1`) → **Iniciar no modo bloqueado** → **Ativar**.
3. Anote a URL que aparece no topo (ex.: `https://chessnr-default-rtdb.firebaseio.com`).

## 4. Regras de segurança
1. No Realtime Database, aba **Regras**.
2. Apague tudo e cole o conteúdo do arquivo [`firebase-regras.json`](../firebase-regras.json) deste projeto.
3. **Publicar**.

O que essas regras garantem:
| Regra | Efeito |
|---|---|
| tudo fechado por padrão (`.read/.write: false`) | nada fora de `lobby/` e `rooms/` pode ser lido ou gravado |
| `auth != null` | só quem passou pelo login anônimo do app acessa |
| `lobby` pode ser **listado**, `rooms` **não** | salas privadas ficam realmente invisíveis: só entra quem sabe o código |
| código precisa casar com `^[A-Z2-9]{6}$` | ninguém cria nós com nomes arbitrários |
| tamanhos máximos em nome e mensagens do relay | evita abuso de espaço |

> São regras **básicas**, adequadas para um jogo casual. Elas não impedem que
> alguém mal-intencionado, usando o SDK, apague uma sala alheia. Para isso seria
> preciso gravar o `uid` do dono em cada sala e conferir nas regras (fica como
> melhoria futura; a lógica do jogo em si é protegida porque o host valida tudo).

## 5. Ligar o jogo ao seu projeto
1. Clique na **engrenagem → Configurações do projeto**.
2. Em **Seus apps**, clique no ícone **Web `</>`**, dê um apelido (ex.: `web`) e **Registrar app**
   (não precisa do Firebase Hosting).
3. Copie o objeto `firebaseConfig` e cole em `js/config.js`, no lugar de `FIREBASE_CONFIG`:
   ```js
   export const FIREBASE_CONFIG = {
     apiKey: "AIza...",
     authDomain: "chessnr.firebaseapp.com",
     databaseURL: "https://chessnr-default-rtdb.firebaseio.com", // ← confira se veio!
     projectId: "chessnr",
     storageBucket: "chessnr.appspot.com",
     messagingSenderId: "123...",
     appId: "1:123...:web:abc...",
   };
   ```
   Se `databaseURL` não vier no trecho copiado, use a URL anotada no passo 3.

> A `apiKey` do Firebase **não é secreta**: ela só identifica o projeto e vai
> mesmo para o navegador de todo mundo. Quem protege os dados são as regras do passo 4.

## 6. Testar
1. Rode o servidor local (`python -m http.server 5173`) e abra `http://localhost:5173`.
2. **Jogar online**: o selo no lobby deve mostrar **🔥 Firebase**.
3. Crie uma sala em um navegador e entre pela lista (ou pelo código) em **outro
   navegador/computador/celular**. O indicador no topo mostra `P2P direto` e a latência.
4. Para ver o plano B funcionando, abra o segundo navegador com `?relay=1` no fim
   da URL: o indicador muda para `via servidor (plano B)`.

## Limites do plano gratuito (Spark)
- 100 conexões simultâneas ao banco · 1 GB armazenado · 10 GB/mês de download.
- O lobby e o relay usam pouquíssimo; partidas P2P quase não tocam o Firebase.
- O servidor de sinalização do PeerJS (`0.peerjs.com`) é público e gratuito, sem garantia
  de disponibilidade. Se ele cair, todo mundo joga pelo plano B automaticamente.
