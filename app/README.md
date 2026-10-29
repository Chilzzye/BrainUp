# BrainUp — aplicativo de computador

Janela nativa (Electron) que abre o **site publicado**. Nada do site foi
mudado: este diretório é independente — `package.json`, `main.cjs`, os scripts
de build e este README —, e o build raiz (`bun run build`) não os toca.

## Por que carrega o site publicado

O backend tem sessão por cookie e trava de origem (403 para requisição vinda
de outra origem), além do login pelo Freebuff. Dentro da janela do Electron a
origem **é** o próprio site, então login, API, cookies e as travas continuam
idênticos ao navegador — sem tocar no servidor.

## Comandos

```bash
cd app
bun install      # baixa o Electron (~110 MB) — só na primeira vez
bun run start    # abre o app apontando para a PRODUÇÃO
bun run start -- --preview   # aponta para o preview
bun run icon     # regenera icon.ico a partir de ../public/logo.png
bun run build    # empacota: dist/BrainUp-win32-x64/BrainUp.exe
bun run installer  # gera o instalador: dist/installer/BrainUp-Setup.exe
```

O `.exe` final fica em `dist/BrainUp-win32-x64/BrainUp.exe`; para distribuir,
use o instalador em `dist/installer/BrainUp-Setup.exe` (~110 MB) — ele copia o
app para `%LOCALAPPDATA%`, cria atalho no Menu Iniciar e na Área de Trabalho e
registra a desinstalação em Configurações → Aplicativos (rode `bun run build`
antes de `bun run installer`). O `icon.ico` fica fora do Git por ser binário de
1,6 MB: `bun run icon` o refaz a partir de `../public/logo.png`.

## Comportamento

- **Uma única instância**: abrir de novo só traz a janela para frente.
- **Sessão persistente**: você continua logado ao fechar e abrir.
- Pop-up do login Freebuff abre **dentro** do app; link externo vai para o
  navegador padrão.
- Permissões (câmera, microfone, local) negadas — o app não precisa delas.
