# Privacidade e dados locais

O VNN Browser foi desenhado como um navegador **local-first**. Nesta versão
não há servidores, contas, anúncios, analytics ou telemetria própria do
projeto.

## O que fica salvo

O estado fica em um arquivo JSON dentro da pasta de dados do aplicativo:

- Windows: `%APPDATA%\VNN Browser\vnn-state.json`
- Linux: `~/.config/VNN Browser/vnn-state.json`
- macOS: `~/Library/Application Support/VNN Browser/vnn-state.json`

Conteúdo:

- abas abertas, títulos, URLs e organização em espaços/pilhas;
- favoritos, histórico de visitas, notas, lista de leitura e downloads;
- preferências de aparência, busca e nome de exibição;
- até 30 abas fechadas usadas por “Reabrir aba fechada”.

O arquivo é texto legível e **não é criptografado**. Qualquer pessoa ou
processo com acesso à sua conta do sistema pode lê-lo. Não armazene segredos
nas notas. O VNN não tem gerenciador de senhas próprio nesta versão.

## Importação de outros navegadores

O importador só lê dados depois que você abre o cartão **Importar de outro
navegador**, marca um ou mais perfis e confirma. São lidos apenas favoritos e
histórico; senhas, cookies, preenchimento automático, extensões e sessões não
são acessados. Bancos SQLite são copiados para uma pasta temporária e removidos
ao final; o perfil de origem não é alterado. Os dados importados passam a fazer
parte do seu arquivo local do VNN, nas mesmas condições acima, e não são
enviados para a rede pelo importador.

## Rede

- O conteúdo das abas é carregado pelo Chromium/Electron diretamente dos sites
  que você visita, com as mesmas implicações de privacidade de qualquer
  navegador Chromium.
- Consultas digitadas na omnibox vão para o mecanismo escolhido (DuckDuckGo é
  o padrão).
- Favicons anunciados por uma página podem ser buscados para exibição na
  interface.
- O VNN não envia seu histórico, favoritos, notas ou URLs ao desenvolvedor.
- O runtime Electron/Chromium pode fazer requisições próprias de componentes
  de código aberto (por exemplo, atualização de componentes do Chromium), de
  acordo com os padrões do upstream. O VNN não desativa todos esses mecanismos
  nesta versão; não trate o aplicativo como um navegador anônimo.

## Permissões

Por padrão, o VNN nega solicitações de câmera, microfone, localização,
notificações, captura de tela, leitura de clipboard e outras permissões
sensíveis. Apenas `fullscreen` e escrita de clipboard sanitizada são liberadas.
O bloqueio é global nesta versão: ainda não há tela para autorizar um site
específico.

## Sem sincronização

Não há login, sync, envio de favoritos, backup em nuvem ou telemetria. O
histórico é local e pode ser apagado no painel correspondente. Excluir o
arquivo de estado reinicia o navegador na primeira execução.

## Limitações

- A segurança do conteúdo depende do modelo de processos e sandbox do
  Chromium/Electron; o VNN não implementa isolamento próprio adicional.
- Páginas da web, anunciantes e provedores de busca aplicam suas próprias
  políticas.
- Não há bloqueador de rastreadores dedicado além das permissões padrão e do
  que o Electron oferece.
- Builds não assinados podem exibir avisos do sistema operacional.

Para relatar uma vulnerabilidade, siga [`SECURITY.md`](../SECURITY.md), não abra
uma issue pública com detalhes exploráveis.
