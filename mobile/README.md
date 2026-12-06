# EntregaProva Mobile

App Expo para Android com a identidade visual do EntregaProva. A jornada inicial cobre o login do motorista, as entregas atribuídas à conta, os detalhes e o envio do canhoto.

1. Entre com uma conta de motorista vinculada à empresa e abra uma entrega pendente ou com comprovante rejeitado.
2. Toque em **Capturar comprovante** na entrega pendente ou em **Reenviar comprovante** abaixo do motivo da rejeição. Fotografe o canhoto.
3. Confira a foto e o nome sugerido. O nome pode ser digitado ou corrigido a qualquer momento antes do envio.
4. Envie o comprovante. A entrega passa a aguardar conferência.

O ML Kit lê a foto original no Android e procura um nome junto ao rótulo do recebedor. A precisão depende da legibilidade do canhoto, especialmente de texto manuscrito. Antes do envio, o app converte a imagem para JPEG e valida o tamanho de até 300.000 bytes. Se não couber, o app pede outra foto. O envio usa a API existente e exige conexão. Quando a API informar que o upload está em andamento ou que a reserva mudou, use **Tentar novamente** para reenviar o mesmo comprovante com a mesma chave de idempotência.

## Desenvolvimento

Use Node.js 22 LTS (22.13 ou posterior), JDK 21 e Android SDK com a plataforma 37, Build Tools 37.0.0, Platform Tools, NDK 27.1.12297006 e CMake 3.22.1. No PowerShell, configure `ANDROID_HOME` com o caminho do SDK. O exemplo usa o caminho padrão do Android Studio no Windows.

```powershell
$env:ANDROID_HOME = "$env:LOCALAPPDATA/Android/Sdk"
npm ci
npm run android
```

Execute os comandos na pasta `mobile`, com um aparelho Android que tenha a depuração USB autorizada ou com um emulador. O OCR usa um módulo nativo incluído na build de desenvolvimento e no APK. O Expo Go não inclui esse módulo. A prévia com `npm run web` serve para conferir o login e o layout, com a chave pública do Firebase configurada em `.env.local`.

Por padrão, o app usa a API e a configuração pública do Firebase do EntregaProva. Para outro ambiente, copie `.env.example` para `.env.local` e ajuste `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_FIREBASE_PROJECT_ID` e, quando necessário, `EXPO_PUBLIC_FIREBASE_API_KEY`. Essas variáveis são públicas e entram no bundle. O APK de teste em homologação deve ser compilado com a URL HTTPS e a configuração Firebase desse ambiente.

## APK local para teste

Em Windows, prefira um caminho curto antes de instalar as dependências. O limite de 260 caracteres do Ninja pode interromper o build a partir da pasta normal do repositório. Para criar uma cópia limpa da revisão atual, execute na raiz do repositório, usando um diretório ainda inexistente em `C:`.

```powershell
New-Item -ItemType Directory -Path C:\epm -ErrorAction Stop
git archive --format=zip -o C:/epm/mobile.zip HEAD -- mobile
Expand-Archive -LiteralPath C:\epm\mobile.zip -DestinationPath C:\epm
Set-Location C:\epm\mobile
```

Na pasta `mobile` escolhida, configure `.env.local` antes do build caso use homologação e execute:

```powershell
$env:ANDROID_HOME = "$env:LOCALAPPDATA/Android/Sdk"
npm ci
npx expo prebuild --platform android --no-install
Set-Location android
.\gradlew.bat :app:assembleRelease -PreactNativeArchitectures=arm64-v8a
& "$env:ANDROID_HOME/platform-tools/adb.exe" install .\app\build\outputs\apk\release\app-release.apk
```

O APK em `android/app/build/outputs/apk/release/app-release.apk` tem o JavaScript embarcado e usa a assinatura de teste gerada pelo projeto Android. Destina-se a instalação nova em aparelhos ARM64 com Android 7.0 (API 24) ou superior. Para um emulador x86-64, use `-PreactNativeArchitectures=x86_64`. Em um aparelho sem depuração USB, transfira o APK e abra-o pelo gerenciador de arquivos do Android.

## APK de distribuição interna pelo EAS

O perfil `preview` gera um APK Android instalável com câmera, OCR nativo e JavaScript embarcado. Use uma conta Expo com acesso ao projeto `@joaovpsantoss-team/entregaprova` e execute na pasta `mobile`:

```powershell
npx eas-cli@27.11.0 whoami
npx eas-cli@27.11.0 build --platform android --profile preview
```

Abra a página da build ao terminar e baixe o APK para instalar no Android. A assinatura é gerenciada pelo EAS. Se o aparelho já tiver o APK local de teste com outra assinatura, use um aparelho com instalação nova para o piloto EAS.

Para disparar pelo GitHub, publique a branch e abra [o painel do projeto Expo](https://expo.dev/accounts/joaovpsantoss-team/projects/entregaprova). Em **Build from GitHub**, selecione a branch ou commit, a plataforma **Android** e o perfil **preview**. A integração aponta para `mobile/`. Confira o commit e o perfil na página da build antes de baixar o APK.

O perfil usa o ambiente `preview` do EAS. Configure nesse ambiente `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_FIREBASE_PROJECT_ID` e `EXPO_PUBLIC_FIREBASE_API_KEY` com a configuração pública exclusiva de homologação. A build do piloto exige esses valores, usa o identificador `com.entregaprova.mobile.pilot` e pode coexistir com a versão de loja. Use uma conta e uma entrega fictícias para validar o upload. Veja os [critérios de distribuição](./DISTRIBUICAO.md).

## Teste com Firebase Emulator

Use uma build de desenvolvimento e o backend local com Auth, Firestore e Storage emulados no projeto `demo-entregaprova`. O seed do backend cria as contas de teste. Importe uma NF-e fictícia com o operador de teste e atribua-a ao motorista de teste antes de abrir o app.

Para usar USB com `adb reverse`, coloque em `.env.local` na pasta `mobile`:

```dotenv
EXPO_PUBLIC_FIREBASE_PROJECT_ID=demo-entregaprova
EXPO_PUBLIC_API_URL=http://127.0.0.1:3000
EXPO_PUBLIC_AUTH_EMULATOR_URL=http://127.0.0.1:9099
```

```powershell
$adb = "$env:ANDROID_HOME/platform-tools/adb.exe"
& $adb reverse tcp:3000 tcp:3000
& $adb reverse tcp:9099 tcp:9099
& $adb reverse tcp:8081 tcp:8081
npm run android
```

`EXPO_PUBLIC_AUTH_EMULATOR_URL` só é usado em desenvolvimento. Confira o login e a restauração da sessão, a permissão de câmera, a sugestão do nome em um canhoto fictício impresso, a correção do campo e a confirmação do envio na entrega.

## Verificações

```powershell
npm run lint
npm run typecheck
npm test
```
