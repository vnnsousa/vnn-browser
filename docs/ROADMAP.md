# Roadmap

O roadmap é intencionalmente realista. Itens são objetivos, não promessas de
data. Contribuições são bem-vindas; veja [`CONTRIBUTING.md`](../CONTRIBUTING.md).

## 0.1.1 — alpha atual

- [x] Importação de favoritos e histórico de Chrome, Edge, Brave, Vivaldi,
  Chromium, Opera e Firefox
- [x] Importação de favoritos por HTML Netscape
- [x] Deduplicação, resumo por origem e interface em `vnn://settings/`
- [x] Smoke Electron real com importação de perfil sintético

## 0.1.0 — primeiro alpha público

- [x] Shell Electron próprio com barra de título, rail e abas verticais
- [x] Abas em `WebContentsView` com isolamento e protocolo interno restrito
- [x] Omnibox com resolução de URL, busca e bloqueio de esquemas perigosos
- [x] Espaços de trabalho, pilhas, abas fixadas e divisão em duas colunas
- [x] Favoritos, histórico, notas, lista de leitura, downloads e preferências
- [x] Paleta de comandos, temas, cor de destaque e atalhos principais
- [x] Persistência local atômica, higienização e recuperação de JSON
- [x] Build Windows via `@electron/packager`
- [x] Testes de estado, navegação, persistência e interface (jsdom)
- [x] Smoke Electron real no CI Linux com Xvfb
- [x] Análise estática do Vivaldi com REA e créditos documentados

## 0.2 — organização e produtividade

- [ ] Arrastar para reordenar abas e mover abas entre pilhas/espaços
- [ ] Busca rápida de abas na paleta com agrupamento por espaço
- [ ] Exportar favoritos em HTML; pastas e ordenação (importação já disponível)
- [ ] Busca no histórico e filtros por site/período
- [ ] Janela privada com sessão em memória e estado não persistido
- [ ] Restaurar posição/tamanho da janela e sessões nomeadas
- [ ] Mais atalhos configuráveis e página de atalhos no `vnn://settings/`
- [ ] Feedback de progresso de download com pausa/retomada

## 0.3 — paridade de recursos de desktop

- [ ] Grade de tiling com 3+ abas e alças de redimensionamento
- [ ] Pilhas em dois níveis, renomear abas e pré-visualização em hover
- [ ] Hibernação de abas e indicador de uso de memória
- [ ] Gestos de mouse básicos e cadeias de comandos
- [ ] Editor de temas com presets, imagem de fundo e variáveis próprias
- [ ] Notas em Markdown com captura de trecho e anexos
- [ ] Web Panels opcionais com lista de URLs permitidas pelo usuário
- [ ] Gerenciamento granular de permissões por site

## 0.4 — robustez e distribuição

- [ ] Instaladores Windows (NSIS/MSIX), Linux (AppImage/DEB) e macOS (DMG)
- [ ] Assinatura/notarização quando houver certificados e mantenedores
- [ ] Atualizações automáticas com verificação de assinatura
- [ ] Testes de ponta a ponta em CI com display virtual
- [ ] Auditoria de acessibilidade por teclado e leitores de tela
- [ ] Testes de segurança do protocolo interno e isolamento de IPC
- [ ] Empacotar e documentar uma política de privacidade para lojas

## Fora do escopo imediato

Cliente de e-mail, calendário, agregador de feeds e sincronização em nuvem
próprios exigiriam backend, identidade, criptografia e uma equipe de operações.
Eles não são necessários para um navegador pessoal local-first e não serão
simulados como se existissem. Um bloqueador de anúncios baseado em listas
abertas é um candidato mais natural para uma versão futura.

## Como ajudar

Escolha um item, abra uma issue descrevendo o recorte e envie um PR pequeno e
testável. Itens de interface devem incluir testes em jsdom quando possível e
uma descrição do comportamento em Electron real quando o smoke puder ser
executado localmente.
