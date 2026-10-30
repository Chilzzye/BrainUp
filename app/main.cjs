// Processo principal do app BrainUp (Electron).
//
// Estratégia deliberada: a janela carrega o SITE PUBLICADO, não um bundle
// local. Assim login do Freebuff, sessão por cookie, a trava de origem (403)
// e toda a API continuam exatamente como estão — o site não muda nada.
//
// Trocar de ambiente: `bun run start -- --preview` abre o preview em vez da
// produção.
const { app, BrowserWindow, Menu, clipboard, dialog, shell, session } = require('electron')
const fs = require('node:fs')
const path = require('node:path')

// Instalador (Squirrel.Windows): o Setup chama o app com `--squirrel-install`,
// `--squirrel-updated`, `--squirrel-uninstall` ou `--squirrel-obsolete` para
// ele criar/apagar os atalhos. Sem este guarda, o app abriria a janela no meio
// da instalação e o Setup ficaria esperando fechar para sempre. Ele cuida do
// atalho e o app só encerra.
if (require('electron-squirrel-startup')) app.quit()

// Log do processo principal: sem isto, quando o app "some" não há como saber
// se foi fechado, quedou o renderizador ou algo chamou o quit. Fica na pasta
// de dados do app (userData), que é a única que um .exe portátil pode gravar.
const LOG_PATH = path.join(app.getPath('userData'), 'brainup.log')
function log(line) {
  try {
    fs.appendFileSync(LOG_PATH, `[${new Date().toISOString()}] ${line}\n`)
  } catch {
    /* sem log não pode ser o motivo de o app parar */
  }
}

// Um renderizador que cai não deve derrubar o app inteiro: recarrega.
function keepAlive(webContents, rotulo) {
  webContents.on('render-process-gone', (_event, details) => {
    log(`render-process-gone (${rotulo}): ${JSON.stringify(details)}`)
    if (details && details.reason !== 'clean-exit' && !webContents.isDestroyed()) webContents.reload()
  })
}

const PRODUCTION = 'https://site-2cc95f027eb5443385a819e2d688ada4.freebuff.page'
const PREVIEW = 'https://site-7451e83658a141fcb1e04c982dae280d.freebuff.page'

const START_URL = process.argv.includes('--preview') ? PREVIEW : PRODUCTION
const START_ORIGIN = new URL(START_URL).origin

/** Login externo: o OAuth precisa acontecer DENTRO do app, senão a navegação
 *  é engolida pelo navegador padrão e a sessão nunca volta para o app.
 *  O Freebuff oferece Google, Apple e GitHub — são estes os domínios. */
function isExternalAuth(host) {
  const ok = (h) => h === 'google.com' || h.endsWith('.google.com') || h.endsWith('.google.com.br') || h === 'github.com' || h.endsWith('.github.com') || h.endsWith('.githubusercontent.com') || h === 'apple.com' || h.endsWith('.apple.com') || h === 'icloud.com' || h.endsWith('.icloud.com')
  return ok(host)
}

/** Vínculo de login: o pop-up do Freebuff/Google abre DENTRO do app; o resto
 *  vai para o navegador padrão (links externos não devem sequestrar a janela). */
function opensInApp(url) {
  try {
    const host = new URL(url).hostname
    const origin = new URL(url).origin
    return (
      origin === START_ORIGIN ||
      host === 'freebuff.com' ||
      host.endsWith('.freebuff.com') ||
      isExternalAuth(host) ||
      url.startsWith('http://localhost')
    )
  } catch {
    return false
  }
}

/** Só link do site ou do Freebuff serve para colar: domínio de provedor
 *  (Google etc.) não é um link de acesso — colar um deles levaria a uma tela
 *  de login que não devolve nenhum código para o app. */
function isPasteableLink(url) {
  try {
    const host = new URL(url).hostname
    const origin = new URL(url).origin
    return origin === START_ORIGIN || host === 'freebuff.com' || host.endsWith('.freebuff.com')
  } catch {
    return false
  }
}

/** Login por e-mail não tem barra de endereço no app: este item de menu
 *  (Ctrl+Shift+L) cola o link que chegou no e-mail e conclui o acesso dentro
 *  da própria janela — sem passar pelo navegador, que não tem esta sessão. */
function pasteLoginLink() {
  if (!window) return
  const text = String(clipboard.readText() ?? '').trim()
  if (text && /^https:\/\//i.test(text) && isPasteableLink(text)) {
    void window.loadURL(text)
    return
  }
  dialog.showMessageBox(window, {
    type: 'warning',
    title: 'Link de acesso',
    message: 'Cole o link que chegou no seu e-mail',
    detail: 'No e-mail, clique com o botão direito no botão de acesso → “Copiar link”. Depois volte ao app e use Ctrl+Shift+L (ou menu Entrar → Colar link de acesso).',
    buttons: ['Entendi'],
  })
}

/** O User-Agent é o ORIGINAL do Electron, sem maquiagem.
 *
 *  A versão anterior apagava `Electron/…` para o app fingir ser Chrome puro.
 *  O efeito foi o contrário do desejado: o UA passava a dizer "Google Chrome
 *  130", mas `navigator.userAgentData.brands` continua sendo o que o Chromium
 *  do Electron declara ("Chromium", "Not?A_Brand" — sem a marca "Google
 *  Chrome"). Esse desencontro entre UA e brands é o sinal clássico de
 *  navegador forjado, e é o que fazia o Turnstile do login falhar SEM nunca
 *  mostrar o desafio para resolver.
 *  Medido no app: ua=Chrome/130 vs brands=[Chromium 130] → "Verification
 *  failed". O painel do Freebuff é o mesmo Electron 33 declarando Electron no
 *  UA — e passa. Então a regra aqui é a oposta da que se intuiu: anunciar
 *  Electron é o que passa, esconder é o que reprova. */

/** (Removida a barreira de provedores.)
 *
 *  Havia um bloqueio que interceptava qualquer navegação para
 *  `accounts.google.com` / `apple.com` e abria um diálogo (“O Google não deixa
 *  entrar por dentro do app”). Ele foi criado quando o login do Google falhava
 *  com “esse navegador ou app pode não ser seguro” — mas a causa daquela falha
 *  era a maquiagem de User-Agent descrita acima, e não uma política
 *  incontornável. Com o UA honesto o fluxo completo passa (medido: identificador
 *  → senha → SetSID → callback → sessão aberta, `/api/me` 200).
 *
 *  O bloqueio em si estava quebrado de duas formas, registradas no log:
 *  1. o atalho “Tentar o Google mesmo assim” liberava **uma URL exata**
 *     (`proceedTo`), então o redirect seguinte do Google voltava a ser
 *     interceptado — o usuário via a conta e o fluxo morria 2 s depois
 *     (`00:19:04 resposta 1` → `00:19:06 resposta 1`);
 *  2. o ramo de subquadro passava para o diálogo a URL de um **frame auxiliar**
 *     e o “Tentar mesmo assim” fazia `loadURL` na janela **principal**, deixando
 *     a tela em `accounts.google.com/_/bscframe` (um frame oculto, corpo vazio).
 */

let window = null

function createWindow() {
  window = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: '#f6f6fa',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      // Nada de Node na página: o site continua sendo só um site.
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  window.once('ready-to-show', () => window.show())
  keepAlive(window.webContents, 'janela principal')
  log('janela criada')

  // (Removido o "chrome shim": o app injetava window.chrome.app/csi/loadTimes
  //  com tempos inventados para parecer Chrome. Além de fabricado — o
  //  loadTimes devolvia horários que não correspondem à navegação real —, ele
  //  só existia para sustentar a maquiagem de UA que agora saiu. Sem ele, a
  //  página vê exatamente o que o Electron é.)
  // Rede de segurança: se a primeira pintura nunca chegar (site fora do ar,
  // rede caindo), a janela aparece assim mesmo — sem isso o app fica "aberto"
  // e invisível, que parece travamento.
  setTimeout(() => {
    if (window && !window.isVisible()) window.show()
  }, 3000)
  window.on('closed', () => { window = null })

  // Site inacessível (502, queda da rede): em vez da página de erro do
  // provedor, um aviso com botão de tentar de novo.
  let loadOffered = false
  window.webContents.on('did-fail-load', (_event, code, description, _url, isMainFrame) => {
    if (!isMainFrame || code === -3 || loadOffered || !window) return // -3 = navegação cancelada
    loadOffered = true
    log(`did-fail-load: ${code} ${description}`)
    void dialog
      .showMessageBox(window, {
        type: 'warning',
        title: 'Sem conexão',
        message: 'Não consegui carregar o site',
        detail: `A rede ou o site pode estar fora do ar (erro ${code}: ${description}). Tente de novo em instantes.`,
        buttons: ['Tentar de novo', 'Fechar depois'],
        defaultId: 0,
        cancelId: 1,
      })
      .then(({ response }) => {
        loadOffered = false
        if (response === 0 && window) void window.loadURL(START_URL)
      })
      .catch(() => {
        loadOffered = false
      })
  })

  // Alvos novos (pop-up de login, target=_blank): mesma origem ou do
  // Freebuff abrem em janela do app; o resto, no navegador do sistema.
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (!opensInApp(url)) {
      void shell.openExternal(url)
      return { action: 'deny' }
    }
    return { action: 'allow' }
  })

  // Navegação interna continua no app; sair da origem vai para o navegador.
  window.webContents.on('will-navigate', (event, url) => {
    if (!opensInApp(url)) {
      event.preventDefault()
      void shell.openExternal(url)
    }
  })

  // (Removido o `will-frame-navigate`: ele existia só para a barreira de
  //  provedores. O ramo tratava todo subquadro, então um redirect auxiliar do
  //  Google — `accounts.google.com/_/bscframe` — caía no diálogo e o “Tentar
  //  mesmo assim” carregava aquela URL na janela **principal**, deixando a tela
  //  num frame oculto e o OAuth morto ali. O quadro principal continua coberto
  //  pelo `will-navigate` acima.)

  // Pop-up de login (Google) nasce daqui: entra no app e segue as mesmas regras
  // da janela principal — provedor de login dentro, o resto no navegador.
  window.webContents.on('did-create-window', (popup) => {
    popup.webContents.setWindowOpenHandler(({ url }) => {
      if (!opensInApp(url)) {
        void shell.openExternal(url)
        return { action: 'deny' }
      }
      return { action: 'allow' }
    })
  })

  void window.loadURL(START_URL)
}

// Uma única instância: abrir de novo só traz a janela existente para frente.
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (window) {
      if (window.isMinimized()) window.restore()
      window.focus()
    }
  })

  // A client hint fica LIGADA (comportamento de estoque). Um experimento com
  // `disable-features=UserAgentClientHint*` tentou igualar as marcas ao Chrome
  // para passar pelo Google: não resolveu e ainda deixava o app inconsistente
  // — UA de Chrome 130 sem responder ao `Accept-CH`, sinal que o Turnstile do
  // login também enxerga. O remendo de marcas vive no whenReady.

  app.whenReady().then(() => {
    app.setAppUserModelId('com.brainup.app')
    log(`app pronto (${app.getVersion()})`)

    // Diagnóstico do login do Google: registra o que o app manda de fato para
    // o Google (UA, marcas da client hint e cabeçalhos Sec-Fetch). Só o
    // caminho, sem query string — ali dentro passa código de autorização.
    session.defaultSession.webRequest.onSendHeaders((details) => {
      try {
        const u = new URL(details.url)
        if (!/(^|\.)google\.com$/.test(u.hostname)) return
        const h = details.requestHeaders || {}
        const ua = String(h['User-Agent'] || '')
        log(
          `google→ ${details.method} ${u.origin}${u.pathname} | UA: ${ua.slice(0, 80)}` +
            ` | CH: ${h['Sec-CH-UA'] || '-'}` +
            ` | fetch: ${h['Sec-Fetch-Site'] || '-'}/${h['Sec-Fetch-Mode'] || '-'}/${h['Sec-Fetch-Dest'] || '-'}`,
        )
      } catch {
        /* diagnóstico nunca pode derrubar o pedido */
      }
    })

    // (Removido o remendo de client hints: forjava Sec-CH-UA dizendo "Google
    //  Chrome 130" só para os domínios do Google — e o log mostrava que nem
    //  nem toda requisição do Google recebia o remendo, então umas viam
    //  "Google Chrome" e outras viam "Chromium". Agora com o UA honesto, as
    //  hints nativas do Electron já são o que a página deve ver.)

    // Processos auxiliares que morrem também são pista: GPU/rede fora do ar
    // derrubam a janela sem nenhum erro visível.
    app.on('child-process-gone', (_event, details) => {
      log(`child-process-gone: ${JSON.stringify(details)}`)
    })

    // Menu mínimo: acelerações de copiar/colar (indispensáveis para colar o
    // link de acesso) e o item que conclui o login a partir do e-mail.
    Menu.setApplicationMenu(
      Menu.buildFromTemplate([
        {
          label: 'BrainUp',
          submenu: [
            { role: 'about', label: 'Sobre o app' },
            { type: 'separator' },
            { role: 'quit', label: 'Sair' },
          ],
        },
        {
          label: 'Entrar',
          submenu: [
            { label: 'Colar link de acesso', accelerator: 'CmdOrCtrl+Shift+L', click: pasteLoginLink },
            { label: 'Abrir meu e-mail (pegar o link)', accelerator: 'CmdOrCtrl+Shift+M', click: () => void shell.openExternal('https://mail.google.com') },
          ],
        },
        {
          label: 'Editar',
          submenu: [
            { role: 'undo', label: 'Desfazer' },
            { role: 'redo', label: 'Refazer' },
            { type: 'separator' },
            { role: 'cut', label: 'Recortar' },
            { role: 'copy', label: 'Copiar' },
            { role: 'paste', label: 'Colar' },
            { role: 'selectAll', label: 'Selecionar tudo' },
          ],
        },
        {
          label: 'Exibir',
          submenu: [
            { role: 'reload', label: 'Recarregar' },
            { role: 'zoomIn', label: 'Aumentar' },
            { role: 'zoomOut', label: 'Diminuir' },
            { role: 'resetZoom', label: 'Tamanho real' },
            { type: 'separator' },
            { role: 'togglefullscreen', label: 'Tela cheia' },
          ],
        },
      ]),
    )

    // Sessão persistente: você continua logado ao fechar e abrir o app.
    // Permissões mínimas — o app não precisa de câmera/microfone/geolocalização.
    void session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => callback(false))

    createWindow()

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })

  app.on('window-all-closed', () => {
    log('window-all-closed (janelas fechadas → saindo)')
    if (process.platform !== 'darwin') app.quit()
  })
}
