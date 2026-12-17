# Avisos de terceiros

O VNN Browser é distribuído sob **GPL-3.0-or-later**. Os componentes abaixo
mantêm suas próprias licenças e avisos de copyright. Esta lista cobre o runtime
distribuído nos builds oficiais e as dependências usadas para desenvolver e
testar o projeto; consulte `package-lock.json` para versões exatas.

## Runtime empacotado

### Electron 45.8.1 — MIT

Copyright (c) Electron contributors  
Copyright (c) 2013-2020 GitHub Inc.

Permission is hereby granted, free of charge, to any person obtaining a copy of
this software and associated documentation files (the "Software"), to deal in
the Software without restriction, including without limitation the rights to
use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of
the Software, and to permit persons to whom the Software is furnished to do so,
subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

Os builds distribuem também o arquivo de licenças do Electron (`LICENSE`) e o
`LICENSES.chromium.html` gerado pelo próprio runtime.

### Chromium e componentes de código aberto do Electron — BSD e outras licenças permissivas

O Electron incorpora Chromium, Node.js, V8, ICU, ffmpeg e vários outros
componentes. Os textos completos e os avisos de copyright acompanham cada
build: consulte `LICENSES.chromium.html` e os arquivos de licença em
`resources/`. O código-fonte do VNN Browser não incorpora código-fonte do
Chromium; ele usa o runtime Electron como biblioteca.

## Ferramentas de desenvolvimento (não incluídas no runtime)

| Pacote | Versão | Licença | Uso |
| --- | --- | --- | --- |
| `@electron/packager` | 20.3.1 | BSD-2-Clause | Gerar builds distribuíveis |
| `acorn` | 8.15.0 | MIT | Verificação sintática no lint |
| `jsdom` | 28.1.0 | MIT | Testes de interface sem abrir janela |

Copyrights: `@electron/packager` © 2015 Max Ogden e contribuidores; Acorn ©
2012-2022 seus contribuidores; jsdom © 2010 Elijah Insua e contribuidores. Os
textos integrais das licenças estão nos respectivos pacotes em `node_modules/`
após `npm install`.

## Inspiração e marcas

**Vivaldi** é uma marca da Vivaldi Technologies AS. O VNN Browser presta
crédito à inspiração recebida do produto Vivaldi, mas é um projeto independente,
sem afiliação, patrocínio ou endosso. Nenhum binário, código-fonte proprietário,
ícone, tema, logotipo ou outro ativo proprietário do Vivaldi é incluído neste
projeto ou em seus builds.

Os nomes de sites de exemplo na página inicial (Wikipédia, GitHub, MDN Web
Docs, DuckDuckGo, YouTube e Reddit) pertencem aos respectivos titulares e são
usados apenas como atalhos para seus endereços públicos.
