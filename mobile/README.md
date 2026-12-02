# EntregaProva Mobile

App Expo para Android com a identidade visual do EntregaProva. A jornada inicial cobre o login do motorista, as entregas atribuídas à conta, os detalhes e o envio do canhoto.

1. Entre com uma conta de motorista vinculada à empresa e abra uma entrega pendente ou com comprovante rejeitado.
2. Toque em **Capturar comprovante** e fotografe o canhoto.
3. Confira a foto e o nome sugerido. O nome pode ser digitado ou corrigido a qualquer momento antes do envio.
4. Envie o comprovante. A entrega passa a aguardar conferência.

O ML Kit lê a foto no Android e procura um nome junto ao rótulo do recebedor. A precisão depende da legibilidade do canhoto, especialmente de texto manuscrito. O envio usa a API existente e exige conexão.

## Desenvolvimento

Na pasta `mobile`, use Node.js 22 LTS, JDK 21 e o Android SDK. Configure `ANDROID_HOME` para o SDK.

```powershell
npm ci
npm run android
```

O comando usa um aparelho Android com depuração USB ou um emulador. A leitura do canhoto exige a build de desenvolvimento do projeto, pois o módulo nativo de OCR é incluído na compilação. Para ver o login e o layout no navegador, configure a chave pública do Firebase em `.env.local` e use `npm run web`.

Por padrão, o app usa a API e a configuração pública do Firebase do EntregaProva. Para apontar para outro ambiente, copie `.env.example` para `.env.local`. Para usar o emulador do Auth, informe também a URL da API de teste e habilite o emulador na configuração do backend.

## APK local para teste

```powershell
npm ci
npx expo prebuild --platform android --no-install
Set-Location android
.\gradlew.bat :app:assembleRelease -PreactNativeArchitectures=arm64-v8a
```

O APK em `android/app/build/outputs/apk/release/app-release.apk` tem o JavaScript embarcado e usa a assinatura de teste gerada pelo projeto Android. O comando gera um APK para celulares Android ARM de 64 bits. Para um emulador x86-64, use `-PreactNativeArchitectures=x86_64`.

Se o Ninja informar que um caminho excede 260 caracteres, compile a partir de uma cópia da pasta `mobile` em um caminho curto, como `C:\epm`. Rode os mesmos comandos nessa cópia para reinstalar as dependências e gerar o projeto Android.

## Verificações

```powershell
npm run lint
npm run typecheck
npm test
```
