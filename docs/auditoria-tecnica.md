# Auditoria técnica do EntregaProva

Referência auditada: `033f590dd3bc1dd1ce7216875a8ae579f96b5751`, branch `main` canônica, em 6 de dezembro de 2026. As notas retratam a referência anterior às correções deste trabalho. O portal publicado apresentou a página inicial e abriu a janela de login com foco no e-mail. O GitHub registrou CI e deploy bem-sucedidos para a referência. A jornada sintética usa Firebase Emulator e as verificações automatizadas do projeto.

Verificações locais da primeira onda: 213 testes de backend passaram com Auth, Firestore e Storage emulados, com um caso já marcado como `todo` e 93,03% de cobertura de linhas. Passaram também 16 testes de smoke, 72 testes web e 12 mobile, além de lint e verificação de tipos nos três pacotes. O Chromium verificou login, abertura direta de um canhoto avulso, conferência e rejeição persistida nos emuladores. A assinatura da foto não estava disponível no emulador sem credenciais; o cenário validou a rejeição nesse estado.

## 1. Maturidade

Escala de 0 a 5. **0** ausente, **1** inicial, **2** cobertura parcial, **3** fluxo implementado com verificações, **4** cobertura operacional demonstrada, **5** controles e aceitação demonstrados em todos os canais pretendidos.

| Pilar | Nota | Principal risco | Prioridade |
|---|---:|---|---|
| Acessibilidade estrutural | 2 | Foco, reflow e controle por leitor de tela ainda sem verificação sistemática | P1 |
| Acessibilidade sensorial | 1 | Aparência fixa no Expo e personalização não exposta | P1 |
| Usabilidade em campo | 2 | Mensagens, ajuda e recuperação diferem entre portal e app | P1 |
| Captura assistida | 2 | OCR Android parcial e tolerância limitada a falhas de captura | P1 |
| LGPD e privacidade | 2 | Dados locais e ciclo de exclusão incompletos | P1 |
| Segurança web e mobile | 3 | Ambiente de preview ligado à infraestrutura publicada e sessão mobile em AsyncStorage | P0 |
| Integridade e operação | 2 | Hash no pacote, com lacuna no histórico da prova desde o recebimento | P1 |
| PWA, offline e desempenho | 2 | Fila web existente e continuidade limitada no aplicativo nativo | P1 |
| Onboarding e suporte | 1 | Instruções pontuais e retorno de status dentro do portal | P2 |
| Funcionamento ponta a ponta | 2 | Portal não abria pelo ID avulso emitido pela API | P1 |
| Engenharia e arquitetura | 2 | Controlador de entrega concentra validação, reserva e persistência | P2 |
| Garantia de qualidade | 3 | Testes de API e regras presentes, com lacunas de E2E e CI mobile | P1 |
| Infraestrutura e FinOps | 2 | Smoke e indicadores básicos presentes, com recuperação e custo a demonstrar | P2 |
| Distribuição e lojas | 1 | APK de preview configurado e distribuição de loja incompleta | P1 |

## 2. Verificação funcional

**OK** indica fluxo com evidência verificável no escopo indicado. **Parcial** indica cobertura incompleta de contrato, cliente ou execução. As indicações de testes a seguir se referem ao ambiente local ou de CI identificado, sem equivalência automática com produção.

| Funcionalidade | Arquivos principais | Status | Evidência ou falha | Ação |
|---|---|---|---|---|
| Página pública e abertura do login | `entregaprova-app/src/pages/LoginPage.tsx` | OK | Página e abertura verificadas no navegador | Revisar idioma e foco no fechamento |
| Login, sessão, verificação de e-mail e papéis | `AuthProvider.tsx`, `auth.middleware.ts`, `mobile/src/session.ts` | Parcial | Testes de acesso e emissão de claims. Sessão nativa usa AsyncStorage | Proteger armazenamento e verificar recuperação em dispositivos |
| Cadastro público | `registration.controller.ts`, `LoginPage.tsx` | Parcial | Contrato cobre documento, verificação e escopo próprio. Entrega de e-mail real fora da verificação | Testar a jornada desde o emulador |
| Convite e vínculo de usuário | `user.controller.ts`, `RegisterUserPage.tsx` | OK | Teste de integração cobre validação e aceite | Cobrir caminho no navegador |
| Pesquisa de motorista e importação | `driver-search.service.ts`, `xmlParser.ts`, `ImportXmlPage.tsx` | OK | Testes cobrem busca por empresa, atribuição e NF-e 4.00 | Corrigir documentação que anuncia CT-e sem parser correspondente |
| Visão geral, lista, filtros e paginação | `delivery-list.service.ts`, `OverviewPage.tsx`, `DeliveriesPage.tsx` | Parcial | Cursor e resumo têm integração. Pesquisa textual do portal atua sobre itens carregados | Explicitar alcance e medir custo antes de ampliar |
| Detalhes e links de canhotos avulsos | `routing.ts`, `deliveryId.ts`, `DeliveryDetailsPage.tsx` | Quebrada | Navegação web descartava o ID avulso válido | Alinhar validação e testar abertura direta |
| Foto, ajuste e anexo web | `ProofPhotoCapture.tsx`, `ProofCropEditor.tsx`, `imageCompression.ts` | Parcial | Preparação e recorte cobertos. Enquadramento assistido e matriz de câmeras pendentes | Adicionar retorno acessível e validar em dispositivos |
| Envio, reenvio e idempotência | `delivery.controller.ts`, `useProofQueue.ts`, `mobile/src/api.ts` | OK | Integração verifica bytes, repetição, concorrência e reenvio após rejeição | Preservar contrato na extração do serviço |
| Conferência, rejeição e acesso à foto | `ReviewPage.tsx`, `delivery.controller.ts` | Parcial | Transições cobertas. Aprovação no web depende de prévia carregada e há tipos permitidos pela API que não são imagens | Validar visualização por tipo e distinguir indisponibilidade de ausência |
| Pendências e aging | `delivery-aging.service.ts`, `PendingDeliveriesPage.tsx` | OK | Integração cobre faixas, total, escopo e paginação | Acompanhar custo em volumes representativos |
| Pacote de comprovação | `proof-package.service.ts`, `ProofPackagesPage.tsx` | Parcial | Suíte verifica contrato e jornada simulada de ZIP e manifesto. Expiração e download em homologação requerem verificação | Exercitar download em homologação e documentar formatos |
| PWA, atualização e instalação | `service-worker.js`, `PwaUpdate.tsx` | Parcial | Testes de cache e atualização. Instalação/retomada Safari e Chrome precisam de dispositivos | Validar instalação e atualizar com fila pendente |
| Fila e rascunhos web | `offline/proofStore.ts`, `offline/useProofQueue.ts` | Parcial | Persistência, leases e reconciliação cobertos em JS. Limpeza ao sair ausente na referência | Integrar inventário, confirmação e limpeza transacional |
| Navegação e entregas no Expo | `mobile/App.tsx`, `mobile/src/driver-navigation.ts` | Parcial | Estado da navegação e contratos testados em JS. Jornada nativa da referência não verificada | Cobrir botões Voltar e acesso ao detalhe no dispositivo |
| Captura associada e avulsa no Expo | `mobile/src/screens/CaptureScreen.tsx`, `photo.native.ts`, `standalone-receipt.ts` | Parcial | Validações locais e integração da API. OCR disponível no Android. Persistência após reinício ausente | Adicionar fila, galeria, OCR iOS e ensaiar câmera real |
| Exclusão, privacidade e suporte público | Ausente como jornada completa na referência | Ausente | Cadastro existe sem caminho de solicitação e acompanhamento | Integrar protocolo, transparência e processamento autorizado |
| APK, Play e iOS | `mobile/eas.json`, `mobile/app.json` | Parcial | Perfil de APK interno. AAB, IPA e critérios de loja incompletos | Configurar perfis e validar assinatura e dispositivo |

Os nomes curtos na matriz pertencem ao cliente ou serviço indicado na mesma linha. Os caminhos completos dos principais achados aparecem abaixo.

## 3. Achados priorizados

| ID | Severidade | Pilar | Categoria | Arquivo e símbolo | Evidência | Impacto | Correção |
|---|---|---|---|---|---|---|---|
| EP-01 | P0 | Segurança e operação | Bug confirmado | `.github/workflows/firebase-hosting-pull-request.yml`, job `preview` | O preview usa as mesmas variáveis de API e Firebase do deploy live | Testes de escrita podem atingir a operação publicada | Usar identidades de homologação e rejeitar coincidência |
| EP-02 | P1 | Funcionamento | Bug confirmado | `entregaprova-app/src/routing.ts`, `parseRoute`; `backend/src/utils/deliveryId.ts`, `isDeliveryId` | Portal aceitava apenas 44 dígitos. API gera e lê `avulso_<UUID>` | Canhoto avulso listado não abre pelo link | Testar ambos os formatos nas três rotas com detalhe |
| EP-03 | P1 | Privacidade | Lacuna de produto/implementação | `entregaprova-app/src/auth/AuthProvider.tsx`, `signOut`; `src/offline/proofStore.ts` no portal | Saída Firebase sem descarte dos registros persistentes | Fotos e dados ficam no aparelho compartilhado | Avisar pendências e limpar por sessão ao confirmar |
| EP-04 | P1 | Segurança mobile | Lacuna de produto/implementação | `mobile/src/auth-persistence.native.ts`, `persistence` | Tokens persistidos por AsyncStorage | Tempo de vida da sessão e proteção em repouso insuficientes para a meta | Migrar para Keychain/Keystore e remover o armazenamento antigo |
| EP-05 | P1 | Campo | Lacuna de produto/implementação | `mobile/src/screens/CaptureScreen.tsx`, `CaptureScreen` | Estado e tentativa associados à tela | Trabalho pode se perder ao reiniciar ou sair da captura | Persistir rascunhos e envios com chave estável e retomada explícita |
| EP-06 | P1 | Lojas | Bloqueador de loja/regulatório | `mobile/eas.json`, `build.preview`; fluxo de exclusão ausente | Apenas APK interno e sem protocolo de exclusão | Preparação incompleta para distribuição pública | AAB/IPA, exclusão, metadados, permissões e validação em aparelhos |
| EP-07 | P1 | Qualidade | Dívida técnica / Arquitetura | `.github/workflows/ci.yml`, `lint-and-build` | A matriz original omite mobile | Regressões de tipos e lógica Expo não bloqueiam o PR | Rodar lint, typecheck e testes mobile |
| EP-08 | P1 | Integridade | Lacuna de produto/implementação | `backend/src/controllers/delivery.controller.ts`, `submitProof`; `backend/src/services/proof-package.service.ts`, `collect` | Impressão de idempotência e hash de exportação existentes, sem hash isolado dos bytes registrado no recebimento | Reconciliação histórica limitada | Registrar hash no recebimento e registrar eventos da transição |
| EP-09 | P2 | Engenharia | Dívida técnica / Arquitetura | `backend/src/controllers/delivery.controller.ts`, `createDeliveryControllers` | Validação, regra de transição, leases, I/O e resposta juntos | Risco de regressão em mudanças simultâneas | Extrair operações sob testes de caracterização |
| EP-10 | P2 | Acessibilidade | Lacuna de produto/implementação | `mobile/app.json`, `userInterfaceStyle`; controles globais equivalentes ausentes no portal | Expo configura aparência clara, sem módulo sensorial | Uso em baixa visão e sob sol continua limitado | Tokens, escala, preferências e validação de leitores |
| EP-11 | P2 | Conferência | Dívida técnica / Arquitetura | `entregaprova-app/src/pages/ReviewPage.tsx`, `ReviewDetails`; `backend/src/config/proof.ts`, `PROOF_MIME_TYPES` | Revisão depende de imagem carregada e a API aceita PDF | PDF válido pode exigir outro meio de conferência | Expor tipo seguro e oferecer visualização compatível |
| EP-12 | P1 | LGPD | Decisão pendente de negócio/jurídico | Política de guarda e mapa formal de tratamento ausentes na referência | Aplicação guarda contas, documentos fiscais, fotos e dados de recebedor | Exclusão sem regra aprovada pode conflitar com obrigações de guarda | Mapear bases, prazos por dado, responsável e restrição de acesso |

## 4. Refatoração de engenharia

Manter controladores HTTP separados da operação transacional de comprovante e das políticas puras de transição. Reaproveitar os adaptadores de storage já injetados. Descrever operações de entrega em OpenAPI e verificar as formas consumidas pelo portal e pelo Expo. Compartilhar somente contratos e transições que têm mais de um consumidor efetivo. Para mídia, manter adaptadores web e nativo com resultado tipado. Usar os índices de escopo no IndexedDB, preservar o cursor composto do Firestore e medir antes de adicionar índice ou materialização de contagens. Verificar que trabalho de I/O externo permaneça fora de callbacks que o Firestore pode repetir.

## 5. Acessibilidade sensorial

Usar preferências persistidas e tokens semânticos para Claro, Escuro, Automático e Alto Contraste. Usar paletas de estado para os quatro grupos de daltonismo, três intensidades, rótulo e ícone, com 7:1 como meta de texto no modo de alto contraste. Fotos, prévia e arquivos ficam fora das transformações. Áudio e vibração são opcionais, com acionamento consentido e eventos de captura, envio e erro. A confirmação visual e o anúncio acessível sempre existem. No web, não presumir detecção de leitor de tela. No nativo, consultar o estado do leitor antes de falar. No Safari PWA, manter alternativa visual e anúncio do sistema quando não houver vibração. Verificar escala, movimento reduzido, foco, permissão negada e uso com uma mão.

## 6. Distribuição e conformidade

| Canal | Estratégia | Critério de liberação |
|---|---|---|
| PWA | Manter o portal instalável | Safari e Chrome, offline, atualização, permissão e limpeza da sessão |
| APK | Expo interno para o piloto gerenciado | Assinatura v2/v3, SHA-256 publicado no canal interno, sem tráfego claro ou backup de sessão, versão e orientação de atualização |
| Google Play | AAB, Play App Signing e piloto fechado | Target API da data da submissão, 64 bits, 16 KB, seletor restrito, Data Safety, IARC, privacidade, exclusão e tipo de conta |
| Apple | Expo com recursos nativos, TestFlight e preparação para Custom Apps | SDK vigente, privacy manifest, App Privacy, permissões em português, exclusão, conta de revisão e verificação das diretrizes 2.1, 3.1.1, 4.2, 4.8 e 5.1.1(v) |

TWA serviria apenas no Android e exigiria Digital Asset Links. Capacitor reaproveitaria mais UI web, mas exigiria reconstruir as integrações da câmera e do OCR já presentes no Expo. React Native permite evoluir o aplicativo do motorista com câmera, OCR, armazenamento protegido e recursos assistivos nativos. A preparação técnica não comprova aprovação de loja. Revalidar na submissão as [regras do Google Play](https://support.google.com/googleplay/android-developer/answer/11926878), [conta pessoal](https://support.google.com/googleplay/android-developer/answer/14151465), [exclusão](https://support.google.com/googleplay/android-developer/answer/13327111), [requisitos Apple](https://developer.apple.com/support/upcoming-requirements/) e [App Store Review Guidelines](https://developer.apple.com/app-store/review/guidelines/).

## 7. Matriz de QA

| Tipo | Ferramenta | Critério | Frequência |
|---|---|---|---|
| Unitário e integração | Vitest, Node test, Firebase Emulator | Regras, bytes, transições, conflitos, isolamento e token verificado | PR |
| Contrato | OpenAPI e testes de contrato existentes | Campos, status e aliases estáveis para os dois clientes | PR |
| E2E web e mobile | Playwright e Maestro | Jornada sintética de importação a pacote e jornada de captura em Android/iOS | PR web e pré-release mobile |
| Mutação | Stryker | Meta inicial de 80% nos módulos críticos selecionados | Agendado |
| Carga, estresse, pico e resistência | k6 | Erros abaixo de 1%, p95 < 800 ms leitura e < 1.500 ms escrita no perfil atual; registrar p99 e memória | Agendado e pré-release |
| Acessibilidade e visual | axe, Playwright, TalkBack, VoiceOver e leitor desktop | WCAG 2.2 AA, 200% de texto, 320 CSS px, sem alteração de fotos | PR e pré-release |
| Segurança | Análise de dependências, Gitleaks, controles do emulador e MobSF | Sem regressão de autorização, segredos, configurações inseguras ou dependências críticas sem triagem | PR e pré-release |
| Rede e resiliência | Playwright e emulador/dispositivo com rede controlada | Envio único após retry, retomada após reinício e limpeza de sessão | PR e pré-release |

## 8. Ordem de execução

1. Isolar preview, corrigir bloqueios e estabelecer verificações de caracterização.
2. Separar transações de entrega do HTTP, congelar contratos e reduzir I/O medido.
3. Tratar inclusão, câmera e fila offline, com descarte confirmado na saída.
4. Preparar distribuição B2B, binários e requisitos das duas lojas.
5. Completar cadeia de custódia, retenção aprovada, operação e capacidade.

Cada onda tem branch, commits atômicos, PR em rascunho e evidência própria. Teste de escrita usa ambiente isolado.

## 9. Pendências externas

- Confirmar controlador, operador, responsável por privacidade, finalidade/base por tratamento, guarda fiscal, exceções, prazo de atendimento e critério de anonimização. O mapa deve incluir identidade e papéis, dados fiscais, nomes, fotos e assinaturas, metadados de mídia, cache, logs e integrações. [LGPD, arts. 6, 15–18 e 46–49](https://planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709compilado.htm)
- Provisionar projeto Firebase e API de homologação isolados, acesso ao storage de teste, contas de desenvolvedor e titularidade dos identificadores, chave Android protegida, conta de revisão e aparelhos para piloto.
- Definir distribuidor corporativo, suporte, revisão dos textos públicos, política comercial B2B, integração ERP e limites operacionais. A validação nativa, a restauração e a submissão dependem dos recursos correspondentes.

## Validação da implementação

O backend passou em 234 testes com Firebase Emulator, com um `todo` existente e cobertura de 93,60% de linhas. Passaram 16 testes de smoke, 73 testes do portal e 12 testes Expo. O Chromium cobre canhoto avulso, descarte em duas abas e solicitação de exclusão. O axe verificou o painel de acessibilidade. O Stryker detectou 75 mutações nos módulos de estados e de chave NF-e, com um timeout e zero mutações sobreviventes.

O teste local de 10 segundos com k6 confirmou os nove envios e seus nove retries sem duplicar IDs ou hashes. O p95 foi 149 ms para upload e 44 ms para leitura. A amostra usa emuladores e não determina capacidade de produção.

O APK Android de teste da onda 4 foi compilado em caminho curto no Windows, instalou e abriu o login no emulador x86_64. Usa certificado de debug com esquema v2, Target API 36 e passou na verificação de alinhamento ZIP de 16 KB. A validação de ARM64, assinatura de distribuição, qualidade da câmera e integração em aparelho físico permanece pendente.

O processamento de exclusão foi testado com conta sintética, incluindo repetição idempotente e revogação. Em produção, exige decisão individual vigente e operação autorizada. A limpeza de fotos no storage permanece em simulação via CLI até a classificação de guarda por comprovante. [Retenção e exclusão](privacidade-retencao.md)
