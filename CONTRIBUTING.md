# Contribuindo com o VNN Browser

Obrigado pelo interesse! O projeto é um alpha e toda ajuda conta: correções,
testes, documentação, acessibilidade, desempenho, tradução e itens do roadmap.

## Antes de tudo: originalidade

Ao contribuir, você declara que tem o direito de enviar o material e concorda em
licenciá-lo sob **GPL-3.0-or-later**, sem termos adicionais.

Não envie:

- código, binários, ícones, temas, fontes, logotipos ou textos copiados do
  Vivaldi ou de outro produto proprietário;
- trechos de código aberto sem sua licença e atribuição;
- dados pessoais de usuários, capturas com informações privadas ou segredos.

Inspiração em comportamento e interfaces públicas é bem-vinda; cópia de ativos
proprietários não é.

## Ambiente

- Node.js 22.12+ e npm
- `npm install` para dependências e runtime Electron
- `npm run check` antes de abrir um PR
- `npm run smoke` em uma sessão desktop para validar a integração Electron real

O renderer não tem bundler. Edite os arquivos em `src/renderer/` e
`src/pages/` diretamente.

## Fluxo sugerido

1. Abra uma issue ou discussion descrevendo o problema e o recorte desejado.
2. Crie uma branch curta: `feat/importar-favoritos` ou
   `fix/focar-omnibox`.
3. Faça mudanças pequenas e focadas; evite misturar refatoração ampla com
   correção.
4. Adicione ou atualize testes e documentação.
5. Execute `npm run check` e, quando houver display, `npm run smoke`.
6. Abra um PR explicando o que mudou, como testar e limitações conhecidas.

Commits em Conventional Commits (`feat:`, `fix:`, `docs:`, `test:`, `chore:`)
ajudam a leitura do histórico, mas não são obrigatórios.

## Estilo de código

- JavaScript moderno, módulos ESM no processo principal, CommonJS apenas nos
  preloads (`*.cjs`).
- 2 espaços, ponto e vírgula, aspas simples no código, LF no fim do arquivo.
- Renderer sem framework e sem `innerHTML` com dados não escapados. Use `esc()`
  ou `textContent`.
- Textos de interface em português do Brasil, com acentuação correta.
- Toda página web continua isolada: não exponha `ipcRenderer`, `fs` ou APIs
  Node a conteúdo HTTP(S). Handlers internos devem validar a origem.
- Qualquer novo comando IPC entra na allowlist e merece teste.
- Não use `console.log` em código de produção do `src/`; erros falam por
  `showToast` ou `console.error` no processo principal.
- Ao alterar o tema, mantenha contraste e test os dois modos (claro/escuro).

## Testes

| Mudança | Onde testar |
| --- | --- |
| Regra de abas/espaços/pilhas | `tests/browser-state.test.js` |
| Resolução de URL/busca | `tests/navigation.test.js` |
| Persistência | `tests/json-store.test.js` |
| Shell, painéis, diálogos, páginas internas | `tests/renderer-dom.test.js` (jsdom) |
| Integração Electron real | `scripts/e2e.mjs` via `npm run smoke` |

Os testes jsdom não substituem o smoke. Ao adicionar algo que usa API nativa,
descreva no PR o resultado de `npm run smoke` em sua máquina.

## Documentação e créditos

Atualize `docs/PARITY.md` e `docs/ROADMAP.md` quando um recurso mudar de estado.
Se usar inspiração de um recurso do Vivaldi, descreva o comportamento observado
ou público; não anexe material proprietário. Créditos a terceiros devem entrar
em `THIRD_PARTY_NOTICES.md`.

## Conduta

Espera-se respeito em issues, revisões e discussões. Leia
[CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md). Para vulnerabilidades, use o processo
privado descrito em [SECURITY.md](SECURITY.md).
