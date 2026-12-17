# Arquitetura do VNN Browser

O VNN Browser é um aplicativo desktop Electron com uma interface de navegador
própria. A regra central é simples: **o shell nunca renderiza páginas da web e
as páginas nunca recebem acesso ao Node.js**.

```mermaid
flowchart LR
  subgraph Main["Processo principal (Node.js + Electron)"]
    BS["BrowserState\nabas, espaços, pilhas, notas..."]
    ST["JsonStore\nvnn-state.json atômico"]
    WV["WebContentsView por aba"]
    IPC["IPC allowlist + validação de origem"]
    BS <--> ST
    IPC <--> BS
    IPC <--> WV
  end

  subgraph UI["Janela principal (sandbox)"]
    R["Shell renderer\nHTML/CSS/JS\nrail + abas + painel + toolbar"]
    P["ui-preload.cjs\ncontextBridge vnnUI"]
    R <--> P
  end

  subgraph Pages["vnn:// (protocolo próprio, origem confiável restrita)"]
    S["vnn://start/\nNova guia"]
    C["vnn://settings/\nConfigurações"]
    IP["internal-preload.cjs\nvnnInternal"]
  end

  R --> P --> IPC
  WV -->|"http(s): sem ponte privilegiada"| Web["Sites"]
  WV -->|"vnn://"| IP --> S & C
  IP -->|"IPC interno validado"| IPC
```

## Processos e camadas

### Processo principal — [`src/main/main.js`](../src/main/main.js)

- Cria a `BrowserWindow` sem moldura nativa, com controles de janela nativos
  sobrepostos (`titleBarOverlay`) e a barra de título desenhada pelo shell.
- Mantém um `WebContentsView` por aba do espaço de trabalho ativo. Os demais
  espaços são persistidos e suas views são recriadas sob demanda.
- Posiciona as views usando o retângulo que o renderer informa para
  `#content-host`. Quando há duas abas divididas, calcula duas colunas com um
  pequeno espaçamento.
- Esconde as views nativas quando um modal, menu de contexto ou paleta de
  comandos está aberto. Sem isso, uma view nativa ficaria por cima do HTML do
  shell.
- Roteia navegação, atalhos, downloads, permissões, estado e protocolo interno.

### Shell da interface — [`src/renderer/`](../src/renderer/)

HTML, CSS e JavaScript sem framework e sem etapa de build. O shell é
responsável por:

- barra lateral de ícones e painéis;
- gaveta de abas verticais, seletor de espaço de trabalho, pilhas e ações de
  divisão de tela;
- barra de título, controles de navegação, omnibox e barra de favoritos;
- renderização dos painéis de favoritos, histórico, notas, lista de leitura,
  downloads e espaços de trabalho;
- diálogos, menus de contexto, paleta de comandos e toasts.

O renderer nunca importa `fs`, `child_process` ou `electron`. Ele só fala com
o processo principal por `window.vnnUI`, exposto por
[`ui-preload.cjs`](../src/preload/ui-preload.cjs).

### Views de conteúdo

Cada aba usa uma `WebContentsView` com:

```js
{
  sandbox: true,
  contextIsolation: true,
  nodeIntegration: false,
  webviewTag: false,
  preload: 'src/preload/internal-preload.cjs'
}
```

O mesmo preload é anexado a todas as views, mas `internal-preload.cjs` só
expõe `window.vnnInternal` quando `location.protocol === 'vnn:'`. Em páginas
HTTP(S), nenhuma API privilegiada é criada. Os handlers internos também
validam a origem do remetente antes de responder.

### Protocolo `vnn://`

O protocolo é registrado como padrão e seguro antes de `app.whenReady()`.
Depois, `protocol.handle('vnn', ...)` atende somente uma lista fechada de
arquivos:

- `/` em `vnn://start` → `src/pages/start.html`
- `/` em `vnn://settings` → `src/pages/settings.html`
- CSS, JS, SVG e arquivos compartilhados explicitamente permitidos.

Não existe acesso arbitrário a arquivos pelo protocolo. As páginas internas
têm CSP restritiva e não carregam recursos remotos.

### Importador de outros navegadores

[`src/main/importer.js`](../src/main/importer.js) é um módulo Node sem
dependência de Electron, responsável por descobrir e ler perfis locais:

- **Chromium e derivados** — Chrome, Edge, Brave, Vivaldi, Chromium e Opera:
  `Bookmarks` (JSON) para favoritos e `History` (SQLite) para histórico.
- **Firefox** — `places.sqlite` (SQLite) para favoritos e histórico.
- **HTML** — arquivo Netscape Bookmark exportado por praticamente qualquer
  navegador; importa favoritos e achata a estrutura de pastas nesta versão.

A descoberta só testa a existência de caminhos e arquivos; não abre bancos nem
lê conteúdo. A leitura ocorre apenas para os perfis que a pessoa marca em
`vnn://settings/` e confirma. Somente URLs `http(s)` são aceitas. Senhas,
cookies, autofill, extensões e sessões não são tocados.

Bancos SQLite são copiados para uma pasta temporária própria (incluindo
`-wal`/`-shm`, quando presentes) e abertos a partir da cópia, para não bloquear
nem modificar o perfil de origem. A leitura usa `node:sqlite` e pede BigInt nos
carimbos de tempo do Chromium, que excedem `Number.MAX_SAFE_INTEGER`.
`BrowserState.importData` normaliza, deduplica por URL, preserva a visita mais
recente e retorna contagens de adicionados/ignorados. A interface é uma
subpágina da configuração interna e o comando `open-import` da paleta reutiliza
a aba `vnn://settings/`, sinalizando a seção de importação.

## Modelo de estado

[`BrowserState`](../src/main/browser-state.js) é uma classe JavaScript pura,
sem dependência de Electron, responsável por regras de negócio e higienização
dos dados. Ela mantém:

| Coleção | Conteúdo |
| --- | --- |
| `workspaces` | espaços de trabalho com nome e cor |
| `tabs` | abas, URL, título, favicon, fixação, pilha e grupo de divisão |
| `stacks` | pilhas de abas por espaço, com cor e estado recolhido |
| `bookmarks` | favoritos sem duplicidade por URL |
| `history` | até 1.500 visitas web recentes, sem páginas internas |
| `notes` | notas de texto simples, opcionalmente ligadas a uma URL |
| `readingList` | itens para ler depois, com marca de lido |
| `downloads` | até 150 registros com progresso e estado |
| `closedTabs` | até 30 abas fechadas para reabrir |
| `settings` | tema, cor, busca, barra de favoritos, animações e nome |

`snapshot()` devolve uma cópia profunda para envio ao renderer. O processo
principal acrescenta metadados de navegação (`canGoBack`, `canGoForward`),
versões do runtime e o tema resolvido.

### Persistência

[`JsonStore`](../src/main/json-store.js) grava em
`<userData>/vnn-state.json` (por padrão `%APPDATA%\VNN Browser\` no Windows,
`~/.config/VNN Browser/` no Linux e `~/Library/Application Support/VNN Browser/`
no macOS). A gravação usa um arquivo temporário irmão e troca atômica; há
fallback de cópia para locks transitórios no Windows. JSON corrompido gera um
backup `.corrupt-<timestamp>` e o aplicativo inicia com os padrões.

As gravações são agrupadas com debounce de 180 ms e confirmadas em
`before-quit`.

## Contrato IPC

O renderer chama `window.vnnUI.command(type, payload)`. O handler
`ui:command` verifica se o remetente é exatamente o `webContents` da janela
principal e despacha para uma allowlist em `handleUiCommand`. Não há IPC
genérico, `eval`, `remote` ou acesso a módulos arbitrários.

| Família | Exemplos de comandos |
| --- | --- |
| Abas | `new-tab`, `activate-tab`, `close-tab`, `reopen-tab`, `cycle-tab`, `navigate` |
| Navegação | `back`, `forward`, `reload`, `stop`, `home`, `open-settings`, `open-import` |
| Organização | `create-stack`, `assign-stack`, `toggle-stack`, `toggle-pin`, `toggle-split`, `split-with` |
| Espaços | `create-workspace`, `switch-workspace`, `rename-workspace`, `delete-workspace` |
| Dados | `toggle-bookmark`, `add-note`, `add-reading`, `clear-history`, `clear-downloads`, `open-download`, `import-scan`, `import-run`, `import-html` |
| Preferências | `update-settings` |
| Janela | `toggle-fullscreen`, `devtools`, `focus-view` |

Eventos do processo principal para o shell usam canais separados:
`state:changed`, `ui:focus-omnibox`, `ui:open-command-palette`,
`ui:toggle-panel`, `ui:toast`.

### Ponte das páginas internas

`window.vnnInternal` expõe apenas:

- `getState()` → configurações, histórico recente, favoritos e versão;
- `updateSettings(patch)` → validação reaproveitada de `BrowserState`;
- `navigate(input)` → resolução de URL/busca no processo principal;
- `scanImportSources()`, `runImport(payload)`, `importHtml()` → importador local;
- `onOpenImporter(callback)` → rolagem até o cartão de importação quando aberto
  pela paleta de comandos;
- `onState(callback)` → atualização depois de mudanças de preferências.

## Navegação e omnibox

[`navigation.js`](../src/main/navigation.js) concentra a política de URLs:

- só `http:`, `https:` e as duas páginas `vnn:` são navegáveis;
- `javascript:`, `data:`, `file:`, `blob:`, `about:`, esquemas de extensão etc.
  digitados na omnibox viram texto de busca, nunca código executável;
- entradas sem esquema reconhecidas como domínio recebem `https://`;
- `localhost`, loopback e faixas privadas usuais recebem `http://`;
- o restante vira consulta no mecanismo escolhido (DuckDuckGo, Brave Search,
  Google ou Bing);
- favicons só são aceitos em `http(s)` ou `data:image/...`.

`setWindowOpenHandler` transforma `window.open`/links `target=_blank` em novas
abas do VNN e nega a janela nativa. Navegações para esquemas não permitidos
são bloqueadas; `mailto:` e `tel:` são entregues ao sistema operacional.

## Segurança e privacidade por padrão

- Todo conteúdo web roda isolado, sem integração Node e sem `<webview>`.
- O preload privilegiado das páginas internas não expõe nada em HTTP(S).
- O shell bloqueia navegação para fora do próprio `index.html` e não abre
  janelas.
- Permissões de câmera, microfone, localização, notificações, leitura de
  clipboard etc. são negadas por padrão. Apenas `fullscreen` e escrita de
  clipboard sanitizada são liberadas nesta versão.
- A paleta de comandos oferece DevTools apenas para a view ativa, útil para
  desenvolvimento; isso não amplia o acesso das páginas ao Node.
- Não há servidor, conta, telemetria própria nem sincronização.
- O importador é opt-in, local e somente leitura; a origem nunca é enviada à
  rede e os dados importados entram no mesmo JSON local não criptografado.
- O histórico e as notas ficam em JSON local não criptografado. Isso é
  documentado em [`PRIVACY.md`](PRIVACY.md); não é um navegador para ameaças de
  alto risco.

## Testes

| Camada | Arquivo | O que valida |
| --- | --- | --- |
| Núcleo | [`tests/browser-state.test.js`](../tests/browser-state.test.js) | abas, espaços, pilhas, divisão, favoritos, histórico, notas, downloads, preferências, higienização |
| Navegação | [`tests/navigation.test.js`](../tests/navigation.test.js) | resolução de URL/busca, bloqueio de esquemas, títulos, favicons |
| Persistência | [`tests/json-store.test.js`](../tests/json-store.test.js) | round-trip, substituição, recuperação de JSON corrompido |
| Processo principal | [`tests/main-ipc.test.js`](../tests/main-ipc.test.js) | IPC autorizado, protocolo `vnn://`, `WebContentsView`, comandos, broadcasts internos, permissões e downloads com Electron simulado |
| Importador | [`tests/importer.test.js`](../tests/importer.test.js) | JSON/HTML/SQLite do Chromium e Firefox, descoberta de perfis, BigInt, deduplicação e falhas não fatais |
| Interface | [`tests/renderer-dom.test.js`](../tests/renderer-dom.test.js) | shell real em jsdom com API simulada, modais, paleta, tema, painéis e páginas internas |
| Lint | [`scripts/lint.mjs`](../scripts/lint.mjs) | sintaxe via Acorn, JSON e espaços em branco finais |
| Ponta a ponta | [`scripts/e2e.mjs`](../scripts/e2e.mjs) | Electron real: views, página interna, IPC, persistência, divisão, importação de perfil sintético e captura opcional |

Os testes unitários e de DOM rodam com `npm test` sem abrir janela. O smoke
Electron exige uma sessão gráfica, é executado localmente por `npm run smoke` e
também roda no job `smoke-linux` do CI em Ubuntu com Xvfb.

## Decisões e trade-offs

- **Sem framework no renderer:** menos ferramentas, fácil de auditar e de
  hackear. O custo é mais código manual de DOM.
- **Uma view por aba, não iframes:** isolamento de processo e sessão do
  Chromium, ao custo de precisar coordenar bounds e foco pelo processo
  principal.
- **Views ocultas durante overlays:** garante que diálogos HTML apareçam por
  cima sem depender de APIs de composição. A página pisca por um instante ao
  abrir um menu de contexto; é um trade-off aceitável nesta versão.
- **Estado em JSON:** inspeção e backup fáceis. Não escala para gigabytes de
  histórico; SQLite pode substituir `JsonStore` no futuro sem mudar a API de
  `BrowserState`.
- **Somente o espaço ativo mantém views vivas:** reduz memória; trocar de
  espaço recarrega as abas quando voltam a ficar visíveis.
