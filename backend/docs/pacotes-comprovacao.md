# Pacotes de comprovação pela API

Implementação da US-05. O contrato específico está em `openapi-pacotes.yaml`.
Os endpoints são adicionados à API existente, com Firebase Auth e Firestore.
Os comprovantes continuam no bucket privado existente do Supabase em produção.

## Solicitação e acompanhamento

1. Autenticar como `admin`, `operator` ou `financeiro` e obter um ID token Firebase.
2. Enviar `POST /api/v1/pacotes-comprovacao` com `Authorization: Bearer TOKEN` e
   `Content-Type: application/json`.

```json
{
  "embarcadorId": "12345678000195",
  "entregaIds": ["35231012345678000195550010000001011234567891"],
  "formato": "ZIP",
  "inicio": "2026-11-01T00:00:00.000Z",
  "fim": "2026-11-30T23:59:59.999Z"
}
```

3. A resposta `202` traz `id`, `status: PROCESSANDO` e o header `Location` para
   `GET /api/v1/pacotes-comprovacao/{id}`. Consultar essa URL com o mesmo token.
   Usar intervalo de pelo menos dois segundos entre consultas.
4. Em `PRONTO`, abrir `urlDownload` resolvida contra a origem da API. O link
   relativo é uma capacidade assinada HMAC-SHA256 válida por 15 minutos, dispensando
   o token Firebase apenas no download. Quem receber o link poderá baixar o ZIP
   durante sua validade. Não registrar nem compartilhar a URL em logs ou tickets.
   Uma nova consulta autenticada fornece um novo prazo de download.
5. Em `FALHOU`, consultar `erro`, corrigir a seleção e criar outra solicitação.

## Conteúdo e decisões de domínio

Por padrão, o ZIP contém `resumo.json`, `manifesto.json` e `fotos/CHAVE44.ext`.
Envie `"formatoResumo": "CSV"` para receber `resumo.csv` no ZIP. O CSV usa UTF-8,
vírgula como separador de colunas e ponto nos valores decimais. Ao importar em
uma planilha, selecione as colunas de chaves, CNPJ e número da nota como texto
para preservar zeros à esquerda e todos os dígitos.
O manifesto registra SHA-256 do resumo e de cada comprovante. O resumo inclui
as notas, datas de importação, quantidade e valor total em reais.
JPEG, PNG, WebP e PDF legado conservam a extensão correspondente ao conteúdo.

Somente entregas `CONFERIDO` do tenant autenticado são aceitas. O limite é de
200 chaves únicas e 20 MiB de comprovantes por pacote. Seleções maiores devem
ser divididas. A seleção explícita consulta apenas as chaves fornecidas.

Como o modelo atual não possui cadastro de embarcadores, `embarcadorId` é o
CNPJ do emitente presente nas posições 7 a 20 da chave NF-e. Essa equivalência
precisa ser confirmada com Produto se o embarcador comercial puder ser diferente
do emitente. O período opcional filtra `criadoEm` (importação), com limites
inclusivos; início e fim devem ser informados juntos em UTC com milissegundos.
As chaves informadas pelo cliente são verificadas pelo servidor. Também é
possível omitir `entregaIds` e informar `inicio` e `fim`. Nesse caso, a API
seleciona as entregas conferidas do emitente no período e no tenant da sessão.
Um período sem resultados ou com mais de 200 entregas produz um pacote em
estado `FALHOU` com o motivo na consulta.

O admin pode convidar membros com papel `financeiro` em `POST /api/v1/usuarios`.
O papel é atribuído via custom claims quando a conta verificada aceita o convite
e permite criar e consultar pacotes do próprio tenant.
A API gera ZIP com resumo em JSON ou CSV. Pedidos de PDF recebem `400`.

## Processamento, retomada e integridade

Cada solicitação é persistida em `tenants/{tenantId}/proofPackages/{id}` antes do
`202`. O processo inicia em segundo plano e usa uma reserva transacional de dez
minutos. Até dois trabalhos são processados por instância. Consultar um trabalho
pendente retoma sua execução quando houver capacidade e a reserva anterior tiver
expirado. Após uma queda do servidor, a retomada depende dessa consulta.
O prazo de coleta é de cinco minutos, respeitando o timeout do adaptador Storage.

O processamento salva metadados e hashes do snapshot do pacote. O ZIP é montado
no download a partir dos objetos privados e os hashes são conferidos novamente.
Isso evita criar outro bucket ou relaxar o limite de tipos do bucket existente.
Até dois downloads são montados simultaneamente por instância; excesso recebe
`429`. Se a política de retenção apagar um original, o link retorna `410`.
Se os bytes tiverem sido alterados, retorna `409`. Nenhum ZIP parcial é enviado.
O link expira independentemente do registro do pacote; esses registros não têm
limpeza automática nesta implementação. Não contêm fotos ou bytes do ZIP.

## Verificação local

Em `backend/` executar lint, build, smoke e `test:emulator`. Definir
`BACKEND_TEST_REPORT_DIR=coverage/api-packages` para manter os relatórios locais
dentro do backend. Os testes de contrato usam HTTP via Supertest, extraem o ZIP
e recalculam seus hashes. O teste de integração importa a NF-e, envia e aprova o
comprovante, solicita o pacote e baixa seu ZIP com Auth, Firestore e Storage
emulados. O adaptador Supabase é verificado com SDK real e HTTP simulado.
## Homologação publicada

Em `backend/`, execute `npm run verify:package` com as variáveis de ambiente
abaixo disponíveis no processo. A execução cria uma NF-e e um comprovante
sintéticos, repete a chave de upload, rejeita a entrega com motivo, reenvia
o comprovante e aprova. Com um token financeiro, a execução também verifica
a pendência no aging. Por fim, solicita o pacote e confere o ZIP e seus hashes.

| Variável | Valor |
|---|---|
| `TARGET_API_URL` | Origem HTTPS da API publicada |
| `EXPECTED_API_REVISION` | SHA completo esperado em `/healthz` |
| `TEST_SMOKE_TENANT` | Tenant dedicado com prefixo `homologacao-` |
| `TEST_OPERATOR_TOKEN` | ID token Firebase de um operador de teste |
| `TEST_DRIVER_TOKEN` | ID token Firebase de um motorista de teste |
| `TEST_FINANCE_TOKEN` | ID token Firebase do financeiro de teste para validar esse papel. Se omitido, o operador solicita o pacote. |
| `SMOKE_WRITE_ENABLED` | `true` para autorizar gravações sintéticas no tenant dedicado |

Use tokens recentes do mesmo tenant e configure-os no ambiente do processo.
O teste cria registros sintéticos que ficam no tenant dedicado após a execução.
