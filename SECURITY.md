# Política de segurança

## Versões suportadas

| Versão | Suporte de segurança |
| --- | --- |
| `0.1.x` (alpha) | correções na branch principal, quando possível |

O projeto tem mantenedores voluntários e ainda não oferece SLA. Ainda assim,
relatos de vulnerabilidade são levados a sério.

## Como relatar

Não abra issue pública com detalhes exploráveis. Depois que o repositório for
publicado no GitHub, use **Security → Report a vulnerability** (GitHub Security
Advisories), que cria uma discussão privada com os mantenedores. Se o canal de
advisory ainda não estiver disponível, contate um mantenedor em particular pelo
e-mail público do perfil dele.

Inclua, se possível:

- versão do VNN/Electron e sistema operacional;
- passos mínimos para reproduzir;
- impacto esperado e observado;
- prova de conceito sem dados pessoais reais;
- sugestão de correção, se houver.

Você pode mencionar o relato publicamente depois de uma correção ou de um prazo
combinado com os mantenedores.

## Modelo de segurança resumido

- conteúdo HTTP(S) roda em `WebContentsView` com `sandbox`, `contextIsolation`,
  sem `nodeIntegration` e sem `webviewTag`;
- `window.vnnInternal` só é exposto em `vnn://` e cada handler IPC interno
  valida a origem;
- o protocolo `vnn://` atende somente arquivos permitidos, sem traversal;
- o shell não navega para fora do próprio HTML e não abre janelas;
- a omnibox bloqueia esquemas como `javascript:` e `data:`;
- permissões sensíveis são negadas por padrão;
- downloads são gravados em `<Downloads>` com nome saneado e sufixo em colisões.
- o importador só responde a IPCs internas autorizadas, lê somente favoritos e
  histórico de perfis explicitamente selecionados, aceita apenas URLs HTTP(S)
  e nunca grava nos bancos de origem (SQLite é lido a partir de cópia).

## Fora do modelo e limitações conhecidas

- conteúdo web e o Chromium/Electron não são auditados por este projeto; a
  segurança do motor depende dos upstreams e de suas atualizações;
- o alpha não tem assinatura de código nem auto-update verificado;
- dados locais (histórico, notas) não são criptografados;
- o botão DevTools na paleta abre ferramentas do Chromium para a página ativa e
  se destina a desenvolvimento;
- a política de permissões é global e conservadora, não granular por site.

## Divulgação responsável

Pedimos um prazo razoável para investigação e correção antes de divulgação
pública. Não exigimos acordo de confidencialidade além do necessário para
proteger quem usa o navegador. Não oferecemos recompensa financeira nesta fase.
