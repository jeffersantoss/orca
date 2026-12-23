# Orca Portable para Windows x64

Compilação independente de [stablyai/orca](https://github.com/stablyai/orca) para uso com atualizações manuais. A variante portátil roda a partir de uma pasta extraída. Preferências, serviços de usuário e caches do Orca e dos agentes podem continuar usando o perfil do Windows. Esta variante não inclui o instalador NSIS nem a implementação do `electron-updater` no aplicativo.

## Como obter a versão

1. Abra [Orca Portable for Windows](https://github.com/jeffersantoss/orca/actions/workflows/orca-portable.yml) e entre em uma execução bem-sucedida que tenha um job Windows.
2. Em **Artifacts**, baixe o ZIP da versão desejada. O resumo do job mostra o SHA-256 do arquivo. Compare-o com o resultado de `Get-FileHash .\Orca-v1.4.321-windows-x64-portable.zip -Algorithm SHA256`, ajustando a versão.
3. Extraia tudo em uma pasta nova e execute `Orca.exe`. Use sempre a pasta completa. Para atualizar, encerre o Orca e extraia a próxima versão em outro diretório.

A compilação usa os recursos originais do Orca e mantém a licença MIT. O aplicativo recompilado não tem a assinatura oficial do fornecedor. Respeite a política da sua organização. O tamanho dos arquivos locais, inclusive `app.asar`, ainda pode causar avisos de processamento no antivírus.

## Operação

- A branch padrão do fork é `portable-windows`. A branch `main` original foi preservada. Os workflows originais ficam arquivados em `.github/upstream-workflows` na branch portátil. Não sincronize a branch portátil diretamente com a main do projeto.
- A cada seis horas, aos 17 minutos, o GitHub consulta as releases oficiais. Execuções agendadas podem atrasar. A seleção aceita versões `vX.Y.Z` publicadas com instalador Windows x64 e descarta rascunhos, prévias e builds móveis. O instalador oficial serve apenas para identificar releases Windows.
- A primeira versão prevista é a v1.4.321. A fila cobre os 45 dias mais recentes a partir desse marco. Cada ciclo processa até oito pendências, duas em paralelo. Cada release é resolvida para o SHA do commit antes da compilação.
- Uma execução com zero pendências termina sem criar um ZIP. Um ZIP já entregue é identificado pelo nome do artefato. O workflow pede retenção de 90 dias, sujeita ao limite do repositório. Falhas de compilação podem ser tentadas novamente no próximo ciclo.
- Para uma versão específica, inclusive anterior à janela, use **Run workflow** na branch `portable-windows` e informe a tag estável. Deixe o campo em branco para verificar pendências. O GitHub pode suspender a agenda depois de 60 dias de inatividade no repositório público. Nesse caso, use **Enable workflow** em Actions.
- O workflow só usa permissões de leitura de conteúdo e, na descoberta, dos artefatos. O job que executa o código da release não recebe credenciais persistidas no Git. Não configure chaves de assinatura nem outros segredos. A execução usa runners hospedados pelo GitHub e as ações de compilação do commit oficial correspondente.
- O código é adaptado no checkout temporário do runner. O projeto original permanece intacto. A dependência de desenvolvimento continua no lockfile para manter a instalação reproduzível e as declarações de tipos. O carregador de execução é substituído por um adaptador local que recusa instalação e download. O menu informa que a atualização é manual. A configuração de atualização dos agentes é independente.
- O build falha se os trechos esperados mudarem, se a biblioteca aparecer entre os módulos empacotados, na pasta de distribuição ou em imports do ASAR, ou se os testes de terminal e CLI falharem. Revise `.github/portable/prepare.mjs` quando a arquitetura mudar. A validação também confere o formato x64, a versão, o arquivo de licença e a integridade do ZIP.
- O resultado fica em Actions, sem criar releases com aparência de versões oficiais. O arquivo `portable-build.json` identifica a origem e o commit.
