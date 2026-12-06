# Contribuindo com o EntregaProva

## Fluxo de trabalho

1. Abra a branch a partir da `main` atual e mantenha commits independentes. No PR, descreva o problema, o comportamento esperado e como reproduzir a verificação com dados sintéticos.
2. Rode lint, tipos, build e testes dos componentes afetados. Use Firebase Emulator para gravações e dados de teste. Quando houver mudança de API, atualize o OpenAPI, gere os tipos do portal e do Expo e rode `npm run contract:check` em `backend`.
3. Resolva comentários e obtenha uma aprovação de outra pessoa. Mudanças depois da aprovação exigem nova revisão. Para arquivos de governança e release, peça revisão aos mantenedores de [CODEOWNERS](.github/CODEOWNERS).
4. Faça merge pelo GitHub após os checks obrigatórios. Use uma branch atualizada. A `main` bloqueia force-push e remoção da branch.

## Checks obrigatórios

- Backend, portal e Expo.
- Build Docker Compose e E2E do portal em Chromium com emuladores.
- Auditoria de dependências do backend e do portal, além do Gitleaks.

## Publicações

- O merge na `main` dispara publicação sequencial. A API precisa responder com o SHA aprovado e passar as verificações publicadas antes da atualização do Firebase Hosting. Confirme os dois jobs e o portal publicado. Use o [runbook do backend](docs/runbooks/backend.md) para investigar falhas e recuperação.
- O preview web usa API e Firebase isolados quando a configuração de homologação está disponível. As verificações com escrita usam uma instalação descartável do Firebase Emulator.
- Para APK, AAB e IPA, confirme o perfil, as variáveis públicas do ambiente, a origem do código, o número da build, a assinatura e o hash do binário. Registre as limitações da validação antes de encaminhar para o piloto. [Distribuição mobile](mobile/DISTRIBUICAO.md)
- Para falhas de segurança, use o canal privado descrito na [política de segurança](SECURITY.md).
