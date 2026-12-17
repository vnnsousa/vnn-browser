# Análise do Vivaldi com REA

Esta é a trilha de pesquisa que orientou o desenho do VNN Browser. O objetivo
foi entender **quais problemas de navegação o Vivaldi resolve e como organiza
suas preferências**, para então escrever uma implementação independente. Não
foi objetivo copiar código, recursos visuais ou a identidade do Vivaldi.

## Alvo e ferramenta

| Item | Observação |
| --- | --- |
| Alvo | Vivaldi instalado em `%LOCALAPPDATA%\Vivaldi\Application\vivaldi.exe` |
| Versão do produto | `8.3.4191.59` (metadados do PE, observação comum do Windows) |
| `vivaldi.exe` | 4.253.096 bytes; SHA-256 `24eeec8f223b032d8234027472df5f05a9701882414f443bbf2994286e97fc34` |
| `vivaldi.dll` | 324.991.912 bytes; SHA-256 `b4fff2f2c39f779c74e3ff748a6249fa9bc380e88804e6d6026f62e6de0812f8` |
| Ferramenta | `rea-agents` 7.2.0, interface CLI |
| Data da coleta | 2026-12-17 |

O servidor MCP `rea` apareceu desconectado e o pacote global estava incompleto.
Instalei o pacote oficial 7.2.0 em uma pasta local ignorada pelo Git e usei o
CLI, que é a alternativa de recuperação documentada pela própria skill. Os
bundles brutos de evidência ficam apenas na máquina de análise; o índice
sanitizado, sem strings proprietárias, está em
[`rea-evidence-index.json`](rea-evidence-index.json).

## O que foi observado

### 1. Inventário do executável

`rea inspect-artifact` confirmou que `vivaldi.exe` é um PE x86-64. O inventário
registra um nó de artefato, sem expansão de contêineres filhos. O resumo dessa
análise tem o ID `ev_5b20e14be61a044fd222b115708f87dd55865dc235c9aee1be668d6abe80f58a`
e aponta para o registro pai
`ev_b2122ad418b20e8d65917e119c8460e4d64c36864321168ec1a6b5d2127886f9`.

Isso estabelece identidade e formato; **não** estabelece comportamento em
execução.

### 2. Definições de preferências e pontos de entrada da interface

`rea analyze-javascript-application` foi executado sobre
`resources/vivaldi`, selecionando três arquivos texto:

- `prefs_definitions.json`
- `main.html`
- `window.html`

O resultado é a evidência
`ev_7996ba5517bb620e647169b94b015df187b321f447f7ca29e31dd243c8a21ebc`.
Cobertura observada:

- 182 arquivos relevantes no inventário; 179 ficaram fora da seleção.
- 262.427 bytes de texto lidos; nenhuma falha de parse ou UTF-8 inválido.
- 2 achados estáticos.
- `parsed_javascript_files: 0` / `visited_ast_nodes: 0`: os arquivos escolhidos
  são JSON e HTML inertes, não módulos JavaScript. Portanto, esta evidência
  **não** é uma análise do código da interface nem uma prova de execução.

O conteúdo de `prefs_definitions.json`, tratado como dado, mostra uma
taxonomia ampla: 62 grupos sob `vivaldi`, 288 preferências na lista
`syncable` e 72 grupos em `chromium`. Entre os grupos `vivaldi` observados
estão `tabs`, `address_bar`, `bookmarks`, `history`, `notes`, `reading_list`,
`panels`, `quick_commands`, `chained_commands`, `mouse_gestures`,
`themes`, `theme`, `status_bar`, `downloads`, `sessions`, `translate`,
`mail`, `calendar`, `feeds` e `sync`.

As chaves `features.mail`, `features.calendar` e `features.feeds` declaram
booleanos com padrão `false` nas definições. Isso mostra que são módulos
separados e desativáveis; não diz como funcionam nem autoriza reutilizá-los.

### 3. Inventário de strings do `vivaldi.dll`

O REA foi usado para percorrer todo o arquivo em janelas de tamanho variável,
por causa do limite de observações por janela. Foram coletadas **574.284
observações de strings imprimíveis UTF-8 com pelo menos 10 caracteres**, em 23
janelas contíguas cobrindo os 324.991.912 bytes. O primeiro registro é
`ev_81ea422677e1385f8dfc7e69ecc913fcd8b5e72cbc2fb4b5e4405e1a038f4f9b`; os IDs
das 23 páginas estão no índice sanitizado.

Entre os sinais que motivaram decisões de produto estão termos como
“Reading List”, “Stacked Split Views” e “Workspaces Workspace Desk”. O
inventário também contém muitos textos do Chromium e de bibliotecas, além de
fragmentos que não são rótulos de interface. Por isso os números acima
**não** devem ser lidos como “574 mil textos de UI” nem como inventário
completo de recursos. As limitações registradas pelo REA foram preservadas no
índice: são execuções de bytes imprimíveis, não estrutura interpretada de
recursos; só UTF-8; textos longos são truncados em 256 caracteres na visão.

### 4. Referências públicas de produto

Para confirmar a taxonomia de recursos sem depender de engenharia reversa de
código proprietário, usei a documentação pública do Vivaldi, principalmente a
[categoria Desktop da Ajuda do Vivaldi](https://help.vivaldi.com/category/desktop/)
e a [página oficial de recursos para desktop](https://vivaldi.com/pt-br/desktop/).
Elas listam, entre outros: abas verticais, grupos de abas (*Tab Stacks*),
abas fixadas, espaços de trabalho, visualização de abas lado a lado, painéis,
gerenciador de notas, lista de leitura, comandos rápidos, cadeias de comandos,
gestos de mouse e temas.

## Da observação para escolhas do VNN

| Sinal no Vivaldi | Decisão independente no VNN Browser 0.1.0 |
| --- | --- |
| Grupo `tabs`, abas fixadas e pilhas | Abas verticais próprias, fixar/desafixar, criar e recolher pilhas, menu de contexto |
| Grupo `reading_list` e “Reading List” | Lista de leitura local com estado lido/não lido |
| Grupo `notes` | Notas de texto simples vinculadas opcionalmente à página atual |
| “Stacked Split Views” / “split view” | Visualização de duas abas lado a lado com `WebContentsView` |
| “workspaces” / “Workspace Desk” | Espaços de trabalho com abas e pilhas próprios |
| Grupos `quick_commands` e `chained_commands` | Paleta de comandos rápidos; cadeias de comandos ficaram no roadmap |
| Grupos `mouse_gestures` | Reconhecido; não implementado nesta versão |
| `mail`, `calendar`, `feeds` | Reconhecidos como módulos separados; não implementados |
| `sync` | Reconhecido; deixado de fora por escolha de privacidade local-first |
| `theme` / `themes` | Temas claro, escuro e automático + cinco cores de destaque |

Tudo que foi efetivamente escrito para o VNN é original: HTML, CSS, JavaScript
e ícones próprios. O binário e os recursos do Vivaldi não são embarcados,
renomeados nem redistribuídos.

## Limites e tentativa de observação em execução

Tentei uma observação de runtime com `rea capture-browser-scenario`, apontando
para o `vivaldi.exe` instalado em modo headless e com perfil temporário
próprio. O host recusou a execução do navegador com `spawn EPERM` antes de
iniciar. A remediação indicada pelo REA (`REA_BROWSER_NO_SANDBOX=true`) foi
tentada uma vez e produziu o mesmo erro. Não houve nova tentativa e nenhuma
evidência de runtime do Vivaldi é reivindicada.

O teste de ponta a ponta do próprio VNN está em [`scripts/e2e.mjs`](../../scripts/e2e.mjs)
e deve ser executado em uma sessão desktop normal com `npm run smoke`. Nesta
máquina de análise, o sandbox do host também encerrou processos Electron antes
de `app.whenReady()`; por isso a validação local automatizada usa testes
unitários, de DOM (jsdom) e do processo principal com Electron simulado.

Posteriormente, o GitHub Actions executou o smoke em Electron real no runner
`ubuntu-latest` com Xvfb e ele passou: página inicial `vnn://`, nova aba,
omnibox, artigo HTTP local, favorito, pilha via diálogo, painel, paleta,
configurações internas, tema, divisão de tela e persistência. As correções
feitas até o smoke passar foram somente no harness de teste e em documentação;
o código de produção é idêntico ao empacotado na tag `v0.1.0`.

## Reprodução

Em uma instalação local do REA 7.2.0, os comandos equivalentes são:

```powershell
rea inspect-artifact "$env:LOCALAPPDATA\Vivaldi\Application\vivaldi.exe" --detail summary --evidence_output vivaldi-exe.json
rea analyze-javascript-application "$env:LOCALAPPDATA\Vivaldi\Application\8.3.4191.59\resources\vivaldi" --source-path prefs_definitions.json --source-path main.html --source-path window.html --detail summary --evidence_output vivaldi-prefs.json
rea inspect-file-strings "$env:LOCALAPPDATA\Vivaldi\Application\8.3.4191.59\vivaldi.dll" --min-length 10 --encodings utf-8 --offset 0 --length 33576320 --detail summary --evidence_output vivaldi-strings-001.json
```

As janelas seguintes devem continuar no offset final da anterior, reduzindo o
`--length` quando o REA informar `fitting_length`. Os comandos acima servem
para auditoria; os arquivos de saída podem conter dados proprietários do
Vivaldi e por isso não fazem parte do repositório público.
