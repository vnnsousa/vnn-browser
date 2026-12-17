# Changelog

Todos os cambios notáveis deste projeto são documentados aqui. O formato segue,
de forma leve, [Keep a Changelog](https://keepachangelog.com/pt-br/1.1.0/) e
versionamento semântico.

## [0.1.1] — 2026-12-17

Versão com importador local de outros navegadores.

### Adicionado

- Importação de **favoritos e histórico** de perfis locais de Google Chrome,
  Microsoft Edge, Brave, Vivaldi, Chromium, Opera e Mozilla Firefox.
- Leitura somente leitura dos dados de origem: JSON de favoritos do Chromium,
  `History` SQLite e `places.sqlite` do Firefox, sempre a partir de uma cópia
  temporária quando é SQLite.
- Importação de favoritos por arquivo **HTML** no formato Netscape, compatível
  com exports de diversos navegadores.
- Deduplicação de favoritos e histórico, preservação da visita mais recente e
  opção de repetir a importação sem criar cópias.
- Cartão **Importar de outro navegador** em `vnn://settings/`, com descoberta de
  perfis, seleção, opções de dados e resumo por origem/avisos.
- Comando **Importar favoritos e histórico de outro navegador** na paleta
  (`Ctrl+K`), que abre as configurações e leva até o importador.
- Novas APIs internas validadas por origem (`internal:import-scan`,
  `internal:import-run`, `internal:import-html`) e comando `open-import`.
- Testes unitários de parsing, descoberta, SQLite, HTML, importação no estado,
  IPC do processo principal e interface jsdom; smoke Electron real cobre a
  importação de favoritos JSON e histórico SQLite de um perfil sintético.

### Limitações conhecidas

- Somente favoritos e histórico são importados. Senhas, cookies, autofill,
  extensões, sessões abertas e listas de leitura de outros navegadores não são
  acessados.
- A estrutura de pastas dos favoritos é achatada nesta versão.
- A importação por HTML cobre favoritos; histórico vem apenas de perfis locais
  SQLite suportados.
- Perfis precisam estar legíveis pelo usuário atual. Bancos bloqueados podem
  produzir avisos; fechar o navegador de origem e tentar de novo costuma bastar.

## [0.1.0] — 2026-12-17

Primeiro alpha público, código próprio sob GPL-3.0-or-later.

### Adicionado

- Shell Electron original com título, rail lateral, abas verticais e favoritos.
- Abas em `WebContentsView` isolada, protocolo interno `vnn://` restrito e
  preload privilegiado apenas para páginas internas.
- Omnibox com mecanismos DuckDuckGo, Brave Search, Google e Bing; bloqueio de
  esquemas perigosos e normalização de domínios locais.
- Abas fixadas, pilhas de abas, espaços de trabalho e divisão em duas colunas.
- Painéis de favoritos, histórico, notas, lista de leitura, downloads e espaços.
- Página inicial interna com atalhos e recentes e configurações ao vivo.
- Paleta de comandos rápidos com teclado.
- Temas automático/claro/escuro, cinco cores de destaque e redução de animação.
- Persistência atômica em JSON, higienização de estado, backup de JSON
  corrompido e reabertura de abas fechadas.
- Permissões sensíveis negadas por padrão; downloads com progresso e estado.
- Testes de núcleo, navegação, persistência e interface jsdom.
- Scripts de lint, empacotamento Electron e smoke ponta a ponta.
- Build Windows x64 portátil com metadados próprios e ícone VNN.
- Documentação de arquitetura, paridade, roadmap, privacidade, segurança,
  licenças e da análise estática do Vivaldi com REA 7.2.0.

### Limitações conhecidas

- Não é um clone completo do Vivaldi e não inclui mail, calendário, feeds,
  sincronização, gestos de mouse, extensões ou temas da comunidade.
- Sem assinatura de código, auto-update ou instalador nesta versão.
- No host de análise restrito, o smoke Electron não pôde ser aberto localmente;
  a validação local foi feita por lint, 31 testes unitários/DOM/processo
  principal e verificação do pacote Windows. O smoke em Electron real foi
  executado no CI Linux com Xvfb e passou, assim como lint/testes em Ubuntu e
  Windows e o empacotamento Windows.

[0.1.1]: https://github.com/vnnsousa/vnn-browser/releases/tag/v0.1.1
[0.1.0]: https://github.com/vnnsousa/vnn-browser/releases/tag/v0.1.0
