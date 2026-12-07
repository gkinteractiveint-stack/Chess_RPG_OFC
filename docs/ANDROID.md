# App Android (APK)

O jogo vai empacotado dentro do APK com o [Capacitor](https://capacitorjs.com):
HTML, JS, músicas e vídeos ficam no aparelho. Partida local e contra o bot
funcionam **sem internet**; o online usa a internet como no site.

## Gerar o APK de novo (depois de mudar o jogo)
Precisa de Node, Android SDK e o JDK 21 que vem com o Android Studio.

```powershell
$env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"
npm run app:apk
```
O arquivo sai em `android/app/build/outputs/apk/debug/app-debug.apk`.
Para abrir o projeto no Android Studio: `npm run app:abrir`.

| Script | O que faz |
|---|---|
| `npm run app:web` | copia `index.html`, `css`, `js`, `assets`, `vendor` para `www/` |
| `npm run app:sync` | o de cima + manda `www/` para o projeto Android |
| `npm run app:apk` | o de cima + compila o APK de teste (debug) |
| `python scripts/gerar-icone.py` | refaz o ícone (cavalo dourado) |

## Instalar no celular
Mande o `.apk` para o celular (cabo, Drive, WhatsApp…), abra e permita
"instalar apps de fontes desconhecidas". O APK debug serve para testar e
distribuir para amigos; para a Play Store é preciso gerar um build *release*
assinado (Android Studio → Build → Generate Signed App Bundle).

## Detalhes do app
- Pacote: `com.chessrpg.app` (em `capacitor.config.json`). Troque antes de publicar
  na Play Store: depois de publicado ele não muda mais.
- Botão "voltar" do Android: fecha janelas/menu, abre a pausa na partida, volta do
  lobby ao início e minimiza o app na tela inicial.
- No app, "copiar código" da sala copia só o código (o endereço interno não serve
  para quem joga pelo site).

## Login com Google no app
O Google não deixa logar dentro de uma WebView, então no app quem abre a escolha
de conta é o próprio Android (plugin `@capacitor-firebase/authentication`). O token
volta para o mesmo Firebase do site: a conta, o perfil e as moedas são os mesmos.

Configuração (uma vez, no [console do Firebase](https://console.firebase.google.com)):
1. **Configurações do projeto → Seus apps → Adicionar app → Android**.
   Pacote: `com.chessrpg.app`.
2. Cole o **SHA-1** da chave que assina o APK. Chave de teste (debug) deste PC:
   `C9:ED:95:36:83:45:FF:CE:B5:7C:FD:24:65:87:8B:D0:17:CC:83:87`
   (para ver de novo: `keytool -list -v -keystore %USERPROFILE%\.android\debug.keystore -alias androiddebugkey -storepass android`).
3. Baixe o `google-services.json` e coloque em `android/app/google-services.json`.
4. Em **Authentication → Método de login**, o **Google** precisa estar ativado.
5. `npm run app:apk` de novo.

Ao gerar a versão *release* (Play Store), cadastre também o SHA-1 da chave de
release (e, se usar a Play App Signing, o SHA-1 que o Play Console mostra) e baixe
o `google-services.json` outra vez.
