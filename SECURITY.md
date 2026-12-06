# Segurança do EntregaProva

## Como reportar

Use **Report a vulnerability** no painel Security do repositório. Informe a revisão, o componente, a fronteira afetada, o impacto observado e as condições da verificação. Use contas e comprovantes sintéticos. A triagem cabe aos mantenedores indicados em [CODEOWNERS](.github/CODEOWNERS). [Canal privado de reporte](https://github.com/EntregaProva/EntregaProva/security/advisories/new)

## Escopo e fronteiras

- O portal e o PWA públicos são entregues pelo Firebase Hosting. O Expo atende a jornada do motorista em Android e iOS. A API Express publicada no Render usa Firebase Auth e Firestore, com comprovantes em bucket privado no Supabase.
- A API valida a sessão e obtém a empresa, o papel e o autor das operações. As combinações permitidas estão em `backend/src/routes/index.ts`. O armazenamento de objetos é acessado pelo servidor, com publicação de links temporários nos fluxos autorizados.
- XML, arquivos de comprovação, identificadores, conteúdo de formulário e metadados da foto vêm de clientes e precisam de validação na API. Canhotos, dados fiscais, credenciais e tokens de download merecem proteção durante captura, recuperação, armazenamento, exportação e descarte.

## Propriedades a preservar

- Uma conta acessa somente a empresa e os papéis da sessão verificada. Um motorista acessa as entregas a ele atribuídas. A mesma fronteira vale nas listas, no detalhe, nas transições e nos arquivos. O acesso ao comprovante depende de autorização antes da criação do link.
- O upload aceita apenas tipos e tamanhos previstos. As transições válidas são verificadas no servidor. A mesma tentativa produz um único comprovante, com hash dos bytes recebidos e trilha de eventos.
- A fila offline fica vinculada à sessão. Na saída confirmada, o produto limpa os dados locais da sessão. Builds de produção usam HTTPS e configuram a autenticação sem emuladores.
- Segredos e credenciais de assinatura ficam nos provedores autorizados. Logs de teste e PRs usam somente dados sintéticos. A homologação tem identidade, configuração e credenciais próprias.

## Triagem

Priorize o acesso entre empresas ou papéis, a exposição de comprovantes assinados, o acesso após revogação, a perda ou substituição indevida de prova e a alteração de configurações que governam a publicação. Identifique se a evidência foi obtida em produção, leitura estática ou ambiente controlado. Registre limitações e compensações separadamente. A existência de um teste ou de uma proteção declarada no repositório exige verificação do ambiente relevante.
