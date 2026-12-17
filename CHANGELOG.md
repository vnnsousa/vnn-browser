# Changelog

Todos os cambios notáveis deste projeto são documentados aqui. O formato segue,
de forma leve, [Keep a Changelog](https://keepachangelog.com/pt-br/1.1.0/) e
versionamento semântico.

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

[0.1.0]: https://github.com/vnnsousa/vnn-browser/releases/tag/v0.1.0
