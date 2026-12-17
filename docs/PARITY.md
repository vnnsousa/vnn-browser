# VNN Browser × Vivaldi: o que existe hoje

O VNN Browser 0.1.1 é um **alpha funcional e independente**, inspirado no
Vivaldi. Ele não é um clone completo nem se apresenta como tal. “Totalmente
igual ao Vivaldi” exigiria anos de engenharia e não poderia ser obtido copiando
o binário proprietário; por isso o projeto prioriza uma base sólida, original e
extensível.

## Implementado nesta versão

| Área | O que já funciona | Evidência / inspiração |
| --- | --- | --- |
| Abas | abas verticais, nova aba, fechar, reabrir fechada, ciclar, fixar/desafixar, estado de carregamento | preferências `tabs`; Ajuda do Vivaldi |
| Pilhas | criar pilha pela aba atual ou menu de contexto, adicionar/mover abas entre pilhas, recolher, renomear, desfazer | Taxonomia de abas e referências públicas a Tab Stacks |
| Espaços de trabalho | criar, trocar, renomear, excluir; abas e pilhas separadas por espaço | strings “Workspace Desk”; Ajuda do Vivaldi |
| Tela dividida | duas abas do mesmo espaço lado a lado; entrar e sair; fechar uma encerra o grupo | strings de Split Views |
| Navegação | omnibox, busca em 4 mecanismos, histórico de navegação, atualizar/parar, início, Nova guia interna | preferências `address_bar`, `vivaldi.features` |
| Abas internas | `vnn://start/` com atalhos e recentes; `vnn://settings/` | decisão própria de produto |
| Favoritos | estrela/atalho Ctrl+D, barra de favoritos, painel, editar título/URL, remover; importação de Chrome, Edge, Brave, Vivaldi, Chromium, Opera, Firefox ou HTML | preferências `bookmarks` |
| Histórico | lista local, visitas recentes, remover item, limpar tudo; importação de perfis Chromium e Firefox | preferências `history` |
| Notas | criar/editar/excluir, vínculo opcional com a página atual | preferências `notes` |
| Lista de leitura | adicionar aba atual, marcar como lido, remover | preferências `reading_list` |
| Downloads | captura via sessão Electron, progresso, estado, concluído, mostrar na pasta | preferências `downloads` |
| Comandos rápidos | paleta Ctrl+K com busca, navegação por teclado, ações de abas, painéis, espaços e temas | preferências `quick_commands` |
| Aparência | tema automático/claro/escuro, 5 cores de destaque, modo de reduzir animações | preferências `theme` e `themes` |
| Atalhos | Ctrl+L/T/W/Shift+T/Tab/D/K/B/H/J/,, F5, F11, Alt+←/→ | produtividade própria |
| Privacidade | isolamento de conteúdo, sem conta, sem sync, permissões negadas por padrão | decisão de produto |
| Persistência | abas, espaços, favoritos, notas, histórico, downloads, preferências e abas fechadas | decisão de produto |

## Parcial ou limitado

- **Painéis:** existem os painéis nativos de favoritos, histórico, notas, lista
  de leitura, downloads e espaços. Não existem painéis web arbitrários,
  tradutor, sessões salvas ou painel de abas em árvore.
- **Tela dividida:** apenas duas abas por vez. Não há grade com três ou mais
  abas, redimensionamento manual pelo handle nem linhas empilhadas.
- **Notas:** texto simples; sem editor rich-text, anexos, pastas ou captura de
  trecho com formatação.
- **Temas:** três modos e cinco presets. Sem editor completo, loja de temas ou
  tema adaptativo pela página.
- **Downloads:** progresso e conclusão; sem pausar/retomar, limite de
  velocidade ou verificação antivírus.
- **Histórico:** visualização, limpeza e importação; ainda sem busca, filtros
  por período ou agrupamento por site.
- **Favoritos:** lista plana; já importa de outros navegadores e de HTML, mas
  ainda sem pastas, tags, exportação ou sincronização.
- **Importador:** inclui favoritos e histórico dos perfis locais suportados;
  não importa senhas, cookies, autofill, extensões ou sessões, e achata pastas
  de favoritos nesta versão.
- **Pilhas:** um nível, com estado recolhido; sem subpilhas, renomear aba
  individual, pré-visualização ou arrastar para reordenar.
- **Comandos:** paleta rápida; sem cadeias de comandos, atalhos customizáveis
  pela interface, aliases ou gestos de mouse.

## Ainda não implementado

- Mail, Calendário e Leitores de Feed/RSS (módulos separados no Vivaldi;
  aparecem desativados nas preferências observadas).
- Sincronização, conta Vivaldi, temas da comunidade e serviços de sincronia.
- Gestos de mouse, rodinha para trocar abas, comandos por cadeia e muitos dos
  atalhos de teclado do Vivaldi.
- Abas horizontais no topo, barra de abas vertical à direita, preview em
  miniatura ao passar o mouse, hibernação, economia de memória e sessões
  salvas nomeadas.
- Janela privada, múltiplos perfis, usuários convidados e troca de perfil.
- Extensões/Chrome Web Store, gerenciador de extensões, Web Panels,
  bloqueador de anúncios/rastreadores embutido e modo leitura.
- Tradução de páginas, dicionário, captura de tela, propriedades de imagem,
  leitor de QR Code e comandos de voz.
- Gerenciador de senhas dedicado, preenchimento automático completo,
  configurações granulares de cookies/câmera/microfone por site.
- Importação de dados de outros navegadores, sincronização de favoritos e
  backup pela interface.
- Atualizações automáticas, assinatura de código e instaladores MSI/DMG/DEB.
- Paridade visual pixel a pixel com o Vivaldi; a identidade visual do VNN é
  própria de propósito.

## Por que não copiamos “tudo”

O Vivaldi é software proprietário. Copiar seus binários, recursos, ícones,
temas e código e apenas trocar o nome seria redistribuição não autorizada e
uso indevido de marca, além de impedir que o resultado fosse realmente open
source. O VNN Browser usa o Chromium/Electron (código aberto) como motor e
implementa seu próprio produto. O Vivaldi recebe crédito pela inspiração; nenhum
ativo proprietário dele é incluído.

Consulte também [`ROADMAP.md`](ROADMAP.md) e
[`research/VIVALDI-ANALYSIS.md`](research/VIVALDI-ANALYSIS.md).
