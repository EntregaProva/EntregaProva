# Distribuição do EntregaProva Mobile

| Perfil | Binário | Uso |
|---|---|---|
| `preview` | APK assinado | Android interno em homologação e aparelhos gerenciados |
| `appstore-preview` | IPA de distribuição App Store | TestFlight com conta e dados de homologação |
| `play` | AAB assinado | Faixas de testes e publicação na Play Console |
| `appstore` | IPA de distribuição App Store | Canal organizacional ou App Store |

O workflow **Preparar binário mobile** é manual e usa a conta EAS via `EXPO_TOKEN`. Os certificados Apple e as chaves Android ficam no provedor de assinatura. Antes de enfileirar uma build, associe as credenciais organizacionais aos identificadores do perfil e configure as variáveis públicas de cada ambiente EAS. O workflow não submete a build às lojas.

## Validação do APK

Use as ferramentas do Android SDK com o APK baixado do EAS. Compare a impressão digital do certificado com a registrada pela equipe e use o SHA-256 do arquivo na entrega via MDM ou página interna HTTPS. No Windows, com o Android SDK configurado:

```powershell
$apk = '.\entregaprova-piloto.apk'
& "$env:ANDROID_HOME\build-tools\37.0.0\apksigner.bat" verify --verbose --print-certs $apk
if ($LASTEXITCODE) { throw 'Assinatura inválida' }
Get-FileHash -LiteralPath $apk -Algorithm SHA256
& "$env:ANDROID_HOME\build-tools\37.0.0\aapt2.exe" dump badging $apk
```

Verifique assinatura v2/v3, identificador, versionCode, `arm64-v8a`, limite de Target API, bibliotecas nativas em páginas de 16 KB, `allowBackup=false` e tráfego HTTP bloqueado no manifesto final. Faça instalação limpa e atualização com a mesma assinatura. Ao mudar de canal, mantenha a separação de identificadores do piloto e da versão de loja. Use MDM para reduzir o atrito da instalação por arquivo.

## Checklist das lojas

- **Google Play.** Configure Play App Signing, teste o AAB em aparelhos de entrada e confirme as exigências de páginas de 16 KB, API de destino e testes fechados na data de submissão. Preencha Data Safety, classificação, conteúdo de acesso, URL de privacidade e solicitação de exclusão. Valide que o seletor do Android funciona sem permissão ampla de mídia. [Target API](https://support.google.com/googleplay/android-developer/answer/11926878) · [Páginas de 16 KB](https://developer.android.com/guide/practices/page-sizes)
- **Apple.** Confirme os identificadores e a assinatura de organização, gere IPA na imagem Xcode associada ao SDK escolhido, revise o relatório de privacidade do binário e valide os textos de permissão. Cubra câmera, leitura nativa, armazenamento protegido, Safe Area, VoiceOver e a jornada offline em iPhone físico. Prepare credenciais de revisão em homologação e comprovantes fictícios. Confira as diretrizes 2.1, 3.1.1, 4.2, 4.8 e 5.1.1(v) conforme o modelo de negócio e os métodos de login. [Requisitos de submissão](https://developer.apple.com/support/upcoming-requirements/) · [Diretrizes de revisão](https://developer.apple.com/app-store/review/guidelines/)
- **Privacidade.** Revise o inventário de e-mail, identificadores, documento fiscal, fotos e dados de recebedor com o responsável pelo tratamento e confirme as declarações do produto e dos SDKs. Aprove os prazos de guarda, o contato oficial e os textos de `/conta.html` antes de usá-los em uma listagem. O protocolo no app e no portal precisa de procedimento de atendimento.
- **Piloto B2B.** Valide primeiro o APK no MDM e o TestFlight fechado. Confirme o titular, os identificadores da organização e o catálogo em Managed Google Play ou Apple Custom Apps antes da distribuição gerenciada. Capture screenshots reais das telas finais para metadados.
