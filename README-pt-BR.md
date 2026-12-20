# pi-img-preview

[English](README.md) · [한국어](README-ko.md) · [日本語](README-ja.md) · [简体中文](README-zh-CN.md) · [Français](README-fr.md) · [Español](README-es.md) · **Português (Brasil)**

Veja prévias de imagens locais acima do editor do [agente de programação Pi](https://pi.dev), sem precisar de um protocolo gráfico do terminal. Os caminhos de imagens no rascunho aparecem como rótulos em uma única linha. Pressione **F8** para abrir uma prévia ou clique em um rótulo no modo de tela cheia do Pi.

**Status:** a versão 0.2.0 está disponível no npm. A extensão é compatível com macOS e Linux e requer Node.js 22.19 ou posterior. Foi desenvolvida com o Pi 1.5.2 e não aceita o formato nativo de caminhos do Windows.

## Instalação

```sh
pi install npm:pi-img-preview
```

Para desinstalar a extensão, execute `pi remove npm:pi-img-preview`.

### Testar a partir do código-fonte

No diretório do código-fonte, execute:

```sh
npm ci --ignore-scripts
npm run build
pi -e ./dist/index.js
```

`-e` carrega a extensão apenas nessa execução do Pi. Para continuar usando a extensão compilada a partir do código-fonte, execute `pi install /absolute/path/to/checkout` depois de compilar. Para desinstalar, execute `pi remove /absolute/path/to/checkout`. Reinicie o Pi depois de recompilar ou atualizar a extensão. Na versão do Pi usada nos testes, `/reload` pode manter em memória módulos carregados anteriormente.

## Como usar

1. Cole uma imagem no Pi com **Ctrl+V**, arraste um arquivo de imagem local para o terminal ou digite o caminho.
2. Pressione **F8** para abrir a primeira prévia. Pressione de novo para a próxima imagem e mais uma vez depois da última para fechar. Em teclados com teclas de mídia, talvez seja preciso **Fn+F8**.
3. No modo de tela cheia (`pi --tui-mode fullscreen`), clique em um rótulo para abrir ou fechar a prévia correspondente. Se houver rótulos fora da área visível, clique em `←` ou `→` na ponta da linha para vê-los. No modo normal, use **F8**.

Ilustração dos controles, sem a área da imagem:

```text
[expanded image]
▾ landscape.png  ▸ portrait.png  ▸ with spaces.png  ▸ tiny.png
```

Os rótulos aparecem na ordem do rascunho e ocupam apenas uma linha. Se não couberem todos, passe de uma página para outra. Só é possível abrir uma prévia por vez:

```text
[expanded image]
← ▸ portrait.png  ▾ with spaces.png  →
```

São exibidos rótulos para até quatro imagens. Ao abrir uma prévia com **F8**, a página com o rótulo correspondente aparece se necessário. A prévia se ajusta à largura disponível e deixa espaço para o editor e o rodapé. Remover um caminho ou enviar o rascunho fecha a prévia correspondente. A extensão **não altera o rascunho nem o conteúdo enviado**. Ela não lê a área de transferência nem inclui imagens nas solicitações enviadas ao modelo.

### Exemplos de caminhos

```text
./screenshot.png
@./photo.jpg
"/Users/me/Pictures/photo with spaces.png"
/Users/me/Pictures/photo\ with\ spaces.png
~/Pictures/animation.gif
file:///Users/me/Pictures/photo%20one.webp
Compare ./overview.png, then ./detail.png.
![overview](./overview.png)
--image=./photo.jpg
'./overview.png''./detail.png'
```

Os caminhos relativos são resolvidos a partir do diretório de trabalho da sessão. Ao escrever um caminho com espaços em uma frase, coloque o caminho inteiro entre aspas ou acrescente `\` antes de cada espaço. Caminhos absolutos vindos do Finder são reconhecidos sem aspas quando ocupam uma linha inteira. A extensão não executa comandos do shell nem expande variáveis ou curingas. Se o nome da imagem terminar com um sinal de pontuação, a extensão tenta primeiro o caminho como foi escrito. Só tenta sem a pontuação final se esse caminho não existir.

Ao arrastar um arquivo do Finder, o caminho às vezes contém `comappleCloudDocs`. Nesse caso, a extensão pode usar o arquivo existente em `com~apple~CloudDocs`. A correção só vale para a prévia. Se o Pi precisar ler o arquivo após o envio, corrija o caminho no rascunho. A extensão não busca imagens em URLs remotas. Se estiver usando SSH, o caminho precisa existir na máquina que executa o Pi.

### A prévia não apareceu?

Aguarde a decodificação da imagem. Se quiser manter o rascunho, salve-o antes de executar `/img-preview-status` no editor vazio. O comando informa se a extensão está ativa, quantas imagens estão na lista e o resultado da última decodificação, incluindo se um caminho alternativo foi usado. Não exibe caminhos locais nem nomes de arquivos.

A extensão identifica o formato da imagem pelo conteúdo do arquivo. Aceita PNG, JPEG (com orientação EXIF aplicada), WebP estático e o primeiro quadro de arquivos GIF. SVG, HEIC, WebP animado e outros arquivos incompatíveis ou ilegíveis são ignorados.

## Como a prévia é renderizada

A prévia é feita de texto colorido. Em cada caractere `▀`, a cor de primeiro plano representa o pixel de cima e a cor de fundo, o de baixo. As duas cores são definidas com uma sequência de escape SGR quando o par muda. Uma prévia de 90×50 pixels ocupa 90 colunas e 25 linhas. Basta ter um terminal com suporte a cores SGR, uma fonte que inclua `▀` (U+2580) e espaço suficiente.

| Modo de cor | Aparência da prévia |
| --- | --- |
| Cores de 24 bits (`COLORTERM=truecolor`, iTerm2, Kitty, WezTerm, Ghostty, VS Code, Windows Terminal ou `PI_TRUE_COLOR=1`) | cores próximas das originais |
| 256 cores (Apple Terminal, `screen`/`tmux` sem indicação de suporte a cores de 24 bits, terminais não reconhecidos ou `PI_TRUE_COLOR=0`) | cores ajustadas à paleta xterm, o que pode criar faixas visíveis nos degradês |
| Sem cor (`NO_COLOR` ou `TERM=dumb`) | prévias desativadas |

## Cores e transparência

| Variável | Padrão | Valores |
| --- | --- | --- |
| `PI_IMG_PREVIEW_COLOR` | `auto` | `auto`, `truecolor`, `256` |
| `PI_IMG_PREVIEW_BACKGROUND` | `#1e1e1e` | `#RRGGBB` |

Se a detecção automática não escolher o modo correto, defina `PI_IMG_PREVIEW_COLOR=truecolor` ou `PI_IMG_PREVIEW_COLOR=256`. Os dois valores têm prioridade sobre `PI_TRUE_COLOR` do Pi. Se as áreas transparentes não ficarem como esperado, use a cor de fundo do terminal. Para um fundo branco, por exemplo, use `PI_IMG_PREVIEW_BACKGROUND='#ffffff'`. Definir `NO_COLOR` ou `TERM=dumb` desativa as prévias independentemente do modo de cor.

## Limites e desenvolvimento

- Somente na interface interativa do terminal. A extensão verifica o rascunho a cada 300 ms, além do tempo de decodificação. Ela não consulta periodicamente a área de transferência nem monitora alterações nos arquivos. Nos modos de saída de texto, JSON ou RPC, não verifica o rascunho periodicamente.
- Arquivos regulares de até 10 MiB e 16 milhões de pixels. A extensão usa um worker Photon WASM por vez em cada sessão, com prazo de 5 segundos para decodificar. Os arquivos são abertos somente para leitura e descartados se mudarem durante o processamento. Esses limites são medidas de proteção, não uma sandbox de segurança.
- Oito imagens decodificadas e até 32 falhas de decodificação são armazenadas em caches separados, com base no caminho e nos metadados do arquivo. A busca é limitada a 32 caminhos candidatos e a rascunhos de até 65.536 unidades de código UTF-16.

```sh
npm run check
npm test
npm run demo
npm pack --dry-run --ignore-scripts
```

`npm run demo` cria imagens de teste em `.demo/` e exibe o widget com o mesmo renderizador, sem iniciar o Pi. Consulte o [guia de verificação](https://github.com/stellarsailor/pi-img-preview/blob/main/docs/verification.md) e a [lista de testes manuais no terminal](https://github.com/stellarsailor/pi-img-preview/blob/main/docs/manual-testing.md) no repositório do código-fonte.

[MIT](LICENSE). A decodificação de imagens usa o [Photon](https://github.com/silvia-odwyer/photon), licenciado sob Apache-2.0. O layout dos rótulos usa os utilitários de largura da TUI do Pi.
