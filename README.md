<p align="center">
  <img src="docs/banner.svg" alt="VNN Browser — seu navegador, do seu jeito, de código aberto" width="100%">
</p>

<p align="center">
  <img src="assets/icon.svg" alt="Logotipo do VNN Browser" width="72" height="72">
</p>

<h1 align="center">VNN Browser</h1>

<p align="center">
  <strong>Um navegador desktop open source, pessoal e altamente configurável — inspirado nas ideias do Vivaldi, com identidade e código próprios.</strong>
</p>

<p align="center">
  <a href="https://github.com/vnnsousa/vnn-browser/releases/tag/v0.1.1"><img src="https://img.shields.io/badge/vers%C3%A3o-0.1.1-ff626c?style=for-the-badge" alt="Versão 0.1.1"></a>
  <a href="https://github.com/vnnsousa/vnn-browser"><img src="https://img.shields.io/badge/GitHub-vnnsousa%2Fvnn--browser-181717?style=for-the-badge&logo=github" alt="GitHub: vnnsousa/vnn-browser"></a>
  <a href="https://github.com/vnnsousa/vnn-browser/actions/workflows/ci.yml"><img src="https://github.com/vnnsousa/vnn-browser/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI"></a>
  <img src="https://img.shields.io/badge/licen%C3%A7a-GPL--3.0--or--later-52d3a2?style=for-the-badge" alt="Licença GPL-3.0-or-later">
  <img src="https://img.shields.io/badge/status-alpha-ffb648?style=for-the-badge" alt="Status alpha">
  <img src="https://img.shields.io/badge/Electron-45-6da9ff?style=for-the-badge" alt="Electron 45">
  <img src="https://img.shields.io/badge/idioma-pt--BR-c88cff?style=for-the-badge" alt="Português do Brasil">
</p>

<p align="center">
  <a href="https://github.com/vnnsousa/vnn-browser"><strong>Repositório oficial: github.com/vnnsousa/vnn-browser</strong></a>
  · <a href="https://github.com/vnnsousa/vnn-browser/releases/tag/v0.1.1"><strong>Release v0.1.1</strong></a>
</p>

<p align="center">
  <a href="#-começando">Começar</a> ·
  <a href="#-o-que-já-funciona">Recursos</a> ·
  <a href="docs/PARITY.md">Paridade com o Vivaldi</a> ·
  <a href="docs/ARCHITECTURE.md">Arquitetura</a> ·
  <a href="docs/ROADMAP.md">Roadmap</a> ·
  <a href="#-créditos-e-independência">Créditos</a>
</p>

---

## Sobre o projeto

O **VNN Browser** é um navegador de desktop escrito em JavaScript sobre Electron
e Chromium. Ele reúne uma barra lateral de abas verticais, espaços de trabalho,
pilhas de abas, tela dividida, painéis de produtividade, notas, lista de
leitura, favoritos, histórico, downloads, comandos rápidos e uma página
inicial própria — tudo com armazenamento local e sem conta.

> **Alpha honesto:** esta é a versão `0.1.1`. O VNN é um projeto original e
> independente, **não um clone completo do Vivaldi**. Copiar o binário
> proprietário e trocar o nome não seria software livre nem legalmente
> sustentável. O que está aqui é código original, licenciado sob GPL-3.0, que
> resolve problemas parecidos com uma identidade própria. O que falta está
> transparente em [docs/PARITY.md](docs/PARITY.md) e [docs/ROADMAP.md](docs/ROADMAP.md).

## ✨ O que já funciona

| | Recurso | Detalhes |
| --- | --- | --- |
| 🗂️ | **Abas verticais** | abas com favicon, estado de carregamento, fixar/desafixar, fechar, reabrir e ciclar |
| 🧩 | **Pilhas de abas** | agrupe abas relacionadas, recolha, renomeie, mova entre pilhas e desfaça o grupo |
| 🪟 | **Tela dividida** | coloque duas abas lado a lado; fechar uma encerra o grupo com segurança |
| 🧭 | **Espaços de trabalho** | contextos separados, cada um com suas abas e pilhas |
| 🔎 | **Omnibox inteligente** | digite URL ou busque com DuckDuckGo, Brave Search, Google ou Bing |
| ⭐ | **Favoritos** | adicione com Ctrl+D ou pela estrela, edite e gerencie no painel ou na barra |
| 🕘 | **Histórico local** | visitas recentes, remoção individual e limpeza total |
| 📝 | **Notas** | crie notas em texto simples e vincule-as à página em que você estava |
| 📚 | **Lista de leitura** | guarde páginas para depois e marque o que já leu |
| ⬇️ | **Downloads** | captura os downloads do Electron com progresso, estado e atalho para a pasta |
| ⌘ | **Comandos rápidos** | paleta Ctrl+K com busca, teclado e ações de abas, painéis, espaços e temas |
| 🎨 | **Aparência própria** | tema automático, claro ou escuro e cinco cores de destaque |
| 🏠 | **Páginas internas** | `vnn://start/` com atalhos e recentes; `vnn://settings/` com ajustes ao vivo |
| 📥 | **Importador de navegadores** | traga favoritos e histórico de Chrome, Edge, Brave, Vivaldi, Chromium, Opera ou Firefox; ou importe favoritos de um HTML |
| 🔐 | **Privacidade por padrão** | conteúdo isolado, sem conta/sync/telemetria própria e permissões sensíveis negadas |

### Atalhos de teclado

| Atalho | Ação | Atalho | Ação |
| --- | --- | --- | --- |
| `Ctrl+T` | Nova aba | `Ctrl+W` | Fechar aba |
| `Ctrl+Shift+T` | Reabrir aba fechada | `Ctrl+Tab` | Próxima aba |
| `Ctrl+Shift+Tab` | Aba anterior | `Ctrl+L` | Focar a barra de endereço |
| `Ctrl+D` | Adicionar/remover favorito | `Ctrl+K` | Comandos rápidos |
| `Ctrl+B` | Painel de favoritos | `Ctrl+H` | Painel de histórico |
| `Ctrl+J` | Painel de downloads | `Ctrl+,` | Abrir configurações |
| `Ctrl+R` / `F5` | Recarregar | `Alt+←` / `Alt+→` | Voltar / avançar |
| `F11` | Tela cheia | `←`/`→` + `Enter` na paleta | Navegar e executar |

Clique com o botão direito em uma aba para fixar, dividir a tela, criar ou mover
uma pilha e fechar. O botão direito no cabeçalho de uma pilha permite recolher,
renomear ou desfazer o grupo.

## 📥 Importar de outro navegador

Abra **Configurações** (`Ctrl+,`) e procure o cartão **Importar de outro
navegador**. Também dá para chegar direto pela paleta de comandos (`Ctrl+K` →
“Importar favoritos e histórico de outro navegador”).

1. Clique em **Procurar navegadores instalados**. O VNN localiza perfis locais de
   **Google Chrome, Microsoft Edge, Brave, Vivaldi, Chromium, Opera e Firefox**,
   mostrando quais têm favoritos e/ou histórico disponíveis.
2. Marque os perfis desejados e escolha importar **Favoritos**, **Histórico** ou
   ambos.
3. Clique em **Importar**. Duplicatas e URLs já existentes são ignoradas, e
   repetir a importação não cria cópias.

Para qualquer navegador que exporte favoritos em **HTML** (formato Netscape),
use **Importar favoritos de arquivo HTML…**. A importação é local e somente
leitura: o VNN nunca altera o perfil de origem, não acessa senhas, cookies,
preenchimento automático ou extensões, e não envia os dados para a rede.
Histórico e favoritos importados entram no mesmo armazenamento local JSON
descrito em [docs/PRIVACY.md](docs/PRIVACY.md).

## 🚀 Começando

### Pré-requisitos

- **Node.js 22.12 ou superior** e npm
- Windows 10/11, Linux ou macOS com sessão gráfica
- Para empacotar: acesso à rede na primeira vez que o Electron for baixado, ou
  um ZIP do Electron já em cache

### Executar a partir do código

```bash
git clone https://github.com/vnnsousa/vnn-browser.git
cd vnn-browser

npm install
npm start
```

O `postinstall` baixa o runtime Electron 45.8.1. Não há etapa de build do
renderer: HTML, CSS e JavaScript são carregados diretamente.

### Scripts

| Comando | O que faz |
| --- | --- |
| `npm start` / `npm run dev` | abre o VNN Browser em modo desenvolvimento |
| `npm test` | executa testes de núcleo, navegação, persistência e interface jsdom |
| `npm run lint` | analisa sintaxe JavaScript com Acorn, JSON e higiene básica |
| `npm run check` | executa lint e testes |
| `npm run smoke` | teste ponta a ponta dentro do Electron real (precisa de sessão gráfica) |
| `npm run package:win` | gera `dist/VNN Browser-win32-x64/` |
| `npm run package:linux` | gera build Linux x64 |
| `npm run package:mac` | gera build macOS arm64 (requer `assets/icon.icns` para ícone próprio) |
| `npm run icons` | regenera PNG/ICO a partir do desenho em Python/Pillow |

### Teste de ponta a ponta e capturas

`npm run smoke` abre uma instância real do Electron com perfil temporário e
testa: página inicial `vnn://`, criação de aba, omnibox, um site HTTP local,
favorito, pilha via diálogo, painel, paleta de comandos, configurações internas,
tema, divisão de tela, persistência em disco e importação real de favoritos e
histórico de um perfil Vivaldi sintético.

Para pedir uma captura opcional da janela (PowerShell):

```powershell
$env:VNN_E2E_SCREENSHOT = "$PWD\docs\screenshots\browser.png"
npm run smoke
```

O smoke precisa de uma área de trabalho interativa. O workflow de CI já o
executa em `ubuntu-latest` com `xvfb-run`, ao lado de lint/testes em Ubuntu e
Windows e do empacotamento Windows.

## 📦 Build distribuível

### Baixar uma release

A release oficial **[VNN Browser v0.1.1](https://github.com/vnnsousa/vnn-browser/releases/tag/v0.1.1)**
está publicada no GitHub com o ZIP portátil
`VNN-Browser-v0.1.1-win32-x64.zip` e `SHA256SUMS.txt`. O SHA-256 do ZIP oficial
está em `SHA256SUMS.txt`, anexado à release.

### Gerar o seu build

```bash
npm run package:win
./dist/VNN\ Browser-win32-x64/VNN\ Browser.exe
```

O build Windows gera um executável portátil com metadados de produto e ícone
próprios. Ele **não é assinado digitalmente**; o Windows pode exibir um aviso
do SmartScreen. Para uma release pública, assine o executável, gere hashes
SHA-256 e anexe o ZIP à release do GitHub.

Para builds offline, defina `VNN_ELECTRON_ZIP_DIR` apontando para a pasta que
contém `electron-v45.8.1-<plataforma>-<arquitetura>.zip`. O empacotador também
procura automaticamente no cache local do projeto.

### Publicar no GitHub

O repositório local já vem com commits e a tag `v0.1.1`. O publicador em
Node.js aceita credencial de três formas: `GH_TOKEN`, `GITHUB_TOKEN` ou uma
sessão autenticada do [GitHub CLI](https://cli.github.com/) (`gh auth login`).
Também é possível reutilizar uma credencial já guardada pelo Git Credential
Manager.

```bash
# opção A: token com permissão para criar repositório e enviar código
export GITHUB_TOKEN='<seu-token>' # No PowerShell: $env:GITHUB_TOKEN = '<seu-token>'
node scripts/publish-github.mjs --owner seu-usuario --visibility public --tags

# opção B: com `gh auth login` já feito, o dono é descoberto pela API
node scripts/publish-github.mjs --visibility public --tags
```

O script executa lint/testes, cria `seu-usuario/vnn-browser` via API REST se
ainda não existir, configura o remoto `origin` e envia a branch atual e as
tags. Ele não grava nem imprime o token; o cabeçalho de autorização do push
existe apenas no ambiente do processo filho do Git. Sem credencial, ele para
com instruções de uso e código de saída diferente de zero.

Use `node scripts/publish-github.mjs --help` para ver todas as opções
(`--repo`, `--visibility`, `--skip-checks`).

Para publicar manualmente a tag depois, caso não use `-PushTags`:

```bash
git push origin v0.1.1
```

O workflow de release empacota o Windows x64, gera `SHA256SUMS.txt` e anexa os
arquivos à release. Ele não assina o executável.

## 🏗️ Como o VNN funciona

O VNN tem três fronteiras bem definidas:

1. **Shell da interface** — um renderer sandbox com HTML/CSS/JS próprio, sem
   Node.js, que só acessa `window.vnnUI` exposto por `contextBridge`.
2. **Processo principal** — valida remetentes IPC, mantém o estado em
   `BrowserState`, persiste em JSON atômico e controla `WebContentsView`,
   janela, downloads, permissões e atalhos.
3. **Conteúdo** — cada aba é uma `WebContentsView` isolada. Apenas as páginas
   internas `vnn://` recebem `window.vnnInternal`; sites HTTP(S) não recebem
   nenhuma ponte privilegiada.

As views nativas são ocultadas enquanto um diálogo, menu ou paleta está aberto,
para que a interface HTML apareça por cima sem conflitos de composição.

Leia [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) para o diagrama, o contrato
IPC, o modelo de dados, a política de URLs e os trade-offs.

### Estrutura do repositório

```text
vnn-browser/
├─ src/
│  ├─ main/        processo principal, estado, navegação e persistência
│  ├─ preload/     pontes contextBridge (shell e páginas internas)
│  ├─ renderer/    shell HTML/CSS/JS da interface
│  └─ pages/       vnn://start/ e vnn://settings/ próprias
├─ tests/          núcleo, navegação, JSON e interface jsdom
├─ scripts/        lint, empacotamento, smoke Electron e ícones
├─ docs/           arquitetura, paridade, roadmap, privacidade e pesquisa REA
├─ assets/         logotipo e ícones originais
└─ .github/        CI, templates de issue/PR e release
```

## 🔒 Privacidade

- Sem conta, sem sincronização, sem analytics ou servidor do VNN.
- Dados de navegação ficam em JSON local não criptografado; veja exatamente o
  que é salvo em [docs/PRIVACY.md](docs/PRIVACY.md).
- Câmera, microfone, localização, notificações e leitura de clipboard são
  bloqueados por padrão nesta versão.
- A paleta de comandos expõe DevTools para a página ativa; isso é uma ferramenta
  de desenvolvimento e não dá acesso Node ao site.
- Limitação importante: o VNN 0.1 é um alpha e não substitui um navegador
  hardened para ameaças de alto risco.

Encontrou uma falha de segurança? Siga [SECURITY.md](SECURITY.md) e evite abrir
detalhes exploráveis em issue pública.

## 🔬 Pesquisa com REA

A direção de produto foi estudada com o **REA 7.2.0** sobre o Vivaldi
8.3.4191.59 instalado localmente. A análise foi estática e comportamental, sem
copiar código ou ativos proprietários:

- `inspect-artifact` do PE x86-64 (SHA-256 do EXE e inventário);
- `analyze-javascript-application` sobre `prefs_definitions.json`, `main.html`
  e `window.html` da pasta de recursos, revelando a taxonomia de preferências
  (62 grupos `vivaldi`, 288 preferências sincronizáveis, 72 grupos Chromium);
- `inspect-file-strings` em todo o `vivaldi.dll`, em 23 janelas, com 574.284
  observações de strings imprimíveis UTF-8 de 10+ caracteres — incluindo muitos
  textos do Chromium e falsos positivos, portanto não tratadas como rótulos
  completos de UI;
- referências públicas da documentação do Vivaldi para confirmar recursos.

A tentativa de observação de runtime com `capture-browser-scenario` foi barrada
pelo sandbox do host (`spawn EPERM`) antes do navegador iniciar; nenhuma
observação de runtime do Vivaldi é reivindicada. A trilha completa, os IDs de
evidência e as limitações estão em
[docs/research/VIVALDI-ANALYSIS.md](docs/research/VIVALDI-ANALYSIS.md) e no
[índice sanitizado](docs/research/rea-evidence-index.json). Os bundles brutos
ficam fora do Git para não redistribuir dados proprietários.

## 🙏 Créditos e independência

**Obrigado ao [Vivaldi Browser](https://vivaldi.com/) e à sua comunidade pela
inspiração.** O Vivaldi mostrou que um navegador pode ser profundamente pessoal,
organizado por abas verticais, pilhas, espaços de trabalho, painéis, notas e
comandos rápidos. O VNN Browser é uma homenagem em forma de software livre a
essas ideias.

- **Vivaldi** é uma marca da Vivaldi Technologies AS.
- O VNN Browser **não é afiliado, patrocinado ou endossado** pela Vivaldi.
- **Nenhum código-fonte, binário, ícone, tema, logotipo ou outro ativo
  proprietário do Vivaldi é incluído** neste repositório ou nos builds.
- O motor é o [Electron](https://www.electronjs.org/), que incorpora
  [Chromium](https://www.chromium.org/), sob suas próprias licenças de código
  aberto. Veja [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## 🤝 Contribuindo

Contribuições originais são muito bem-vindas: correções, testes, acessibilidade,
desempenho, traduções e recursos do roadmap. Leia
[CONTRIBUTING.md](CONTRIBUTING.md) antes de abrir um PR. Participe com respeito
pelo [Código de Conduta](CODE_OF_CONDUCT.md).

Não envie código, imagens, temas ou textos copiados do Vivaldi ou de outro
software proprietário. Contribuições de terceiros devem ser compatíveis com a
GPL-3.0-or-later e trazer atribuição adequada.

## 📄 Licença

Copyright © 2026 VNN Browser Contributors.

Distribuído sob a **GNU General Public License v3.0 ou posterior**
(`GPL-3.0-or-later`). Veja [LICENSE](LICENSE) e [NOTICE](NOTICE).

---

### English overview

**VNN Browser** is an original, open-source desktop browser built with Electron
and Chromium, inspired by the personal, customizable workflow pioneered by
Vivaldi. Version 0.1.1 includes vertical tabs, tab stacks, workspaces, two-pane
split view, bookmarks, local history, notes, reading list, downloads, a command
palette, themes, private `vnn://` start/settings pages, and a local importer for
bookmarks and history from other browsers. It is an early
alpha, **not a complete Vivaldi clone**, and contains no proprietary Vivaldi
code or assets. Licensed under GPL-3.0-or-later. See [docs/PARITY.md](docs/PARITY.md)
for the feature matrix and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the
design.
