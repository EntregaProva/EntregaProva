# Retenção e exclusão no EntregaProva

## Decisão operacional

O EntregaProva separa a exclusão da conta da guarda de comprovantes. A conta, o perfil de cadastro e o convite aceito podem ser removidos após verificação da identidade e decisão da organização responsável pelo tratamento. Uma solicitação de conta preserva notas fiscais, comprovantes, hashes e eventos de custódia. [LGPD, arts. 15, 16 e 18](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709compilado.htm)

Quando a documentação dá suporte a lançamentos fiscais, a análise considera o art. 195 do CTN e a legislação aplicável à operação. Registre a obrigação concreta, o início e o fim da guarda e eventual suspensão por disputa, fiscalização ou obrigação contratual. Na ausência de classificação ou se houver bloqueio de guarda, o comprovante é preservado e o caso vai para revisão. O limite técnico de 60 dias do inventário serve à simulação de volume em storage. [CTN, art. 195](https://www.planalto.gov.br/ccivil_03/leis/l5172compilado.htm#art195)

## Inventário para decisões

| Grupo | Ação na exclusão de conta |
|---|---|
| Credenciais e sessões | Desativar no Auth, revogar sessões, remover a conta após concluir as verificações |
| Perfil de cadastro e convite aceito | Excluir os registros que correspondem ao UID do protocolo |
| Metadados fiscais, fotos, assinaturas e evidências | Preservar sob acesso restrito até revisão individual da guarda |
| Eventos probatórios e hashes | Preservar com restrição de acesso. Revisar o vínculo identificador logo que a finalidade permitir |
| Cache e fotos no dispositivo | Limpar ao confirmar a saída da sessão. Validar reaproveitamento apenas em contexto autorizado |
| Solicitação de exclusão | Conservar protocolo, estado, data e referência de aprovação para prestação de contas. Remover o UID ao concluir |

## Aprovação e execução

1. Consulte a solicitação com `npm run privacy:account -- --projeto=ID --protocolo=UUID`. O comando faz simulação por padrão.
2. A pessoa responsável pela organização confirma identidade, propriedade dos registros e possíveis exceções de guarda. A equipe de privacidade registra a decisão com acesso administrativo auditado em `aprovacoesPrivacidade/{protocolo}`. A coleção fica fora do acesso direto dos clientes.
3. O documento deve conter `status: APROVADA`, `uid` da solicitação, `referencia` da decisão, `escopo: CONTA_E_PERFIL`, `provas: PRESERVAR`, `guardaDaIdentidadeRevisada: true`, `responsavel` e `validaAte` em ISO. Para administradores, informe `administradorSubstituto` ativo da mesma empresa e sem solicitação de exclusão.
4. Com a aprovação vigente, o operador autorizado define `ACCOUNT_DELETION_APPROVAL_REFERENCE` e executa o comando com `--apply --confirmar-producao` no projeto correto em `NODE_ENV=production`. Ensaie primeiro o mesmo caso em emuladores, incluindo repetição e verificação dos registros preservados. Registre o resultado pelo protocolo.
5. Guarde a prova da análise e comunique o resultado pelo canal de privacidade aprovado pela organização. A retenção de fotos no storage continua com inventário em simulação até que a classificação e o bloqueio de guarda estejam disponíveis por comprovante.

Referências para revisar a decisão com a operação. [LGPD](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709compilado.htm) · [Exclusão no Google Play](https://support.google.com/googleplay/android-developer/answer/13327111) · [Exclusão na App Store](https://developer.apple.com/help/app-review/guideline-reference/5-1-1-account-deletion/)
