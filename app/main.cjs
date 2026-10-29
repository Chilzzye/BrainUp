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

/** Só link do site ou do Freebuff serve para colar: os domínios de provedor
 *  (Google etc.) entrariam aqui só para bater na mesma barreira de antes. */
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

/** Navegadores não anunciam Electron; sem isso, provedores de login/antispam
 *  podem tratar o app como suspeito. Mantém Chrome e Safari no lugar. */
const browserLikeUA = (ua) => ua.replace(/\sElectron\/\S+/g, '').replace(/\sbrainup-app\/\S+/g, '').replace(/\sBrainUp\/\S+/g, '')

/** Google e Apple recusam login dentro de apps embarcados (política pública
 *  do Google: “This browser or app may not be secure”, que vira a tela
 *  “esse app pode não ser seguro” e fecha). Não é consertável por UA. Em vez
 *  de deixar o usuário bater nisso, o app explica e aponta o caminho que
 *  funciona: link por e-mail.
 *  O GitHub fica de fora desta barreira: ele não tem essa regra e o login lá
 *  funciona dentro do app. */
function isBlockedProviderLogin(url) {
  try {
    const u = new URL(url)
    const host = u.hostname
    if (host === 'accounts.google.com' || host === 'accounts.youtube.com') return true
    if (host === 'appleid.apple.com' || host === 'apple.com') return true
    return false
  } catch {
    return false
  }
}

let explainingProvider = false
let proceedTo = ''

/** Oferece o caminho alternativo; o segundo botão segue para o Google mesmo
 *  assim, caso um dia a política mude ou o usuário queira conferir. */
function explainProviderLogin(target) {
  if (explainingProvider || !window) return
  explainingProvider = true
  dialog
    .showMessageBox(window, {
      type: 'info',
      title: 'Entrar pelo Google',
      message: 'O Google não deixa entrar por dentro do app',
      detail:
        'Regra do Google para aplicativos de desktop — acontece com qualquer app, não só com este, e é por isso que aparece “esse navegador ou app pode não ser seguro”.\n\nO caminho que funciona aqui é pelo e-mail: peça o link na tela de login, abra o e-mail no navegador, copie o link e volte ao app para colar em Entrar → Colar link de acesso (Ctrl+Shift+L).',
      buttons: ['Abrir meu e-mail', 'Tentar o Google mesmo assim', 'Voltar'],
      defaultId: 0,
      // Esc = voltar para o login; sem esta terceira opção o cancel ia parar
      // justamente na rota que o Google recusa.
      cancelId: 2,
    })      .then(({ response }) => {
        explainingProvider = false
        log(`dialogo provedor: resposta ${response}`)
        if (!window) return
      if (response === 0) void shell.openExternal('https://mail.google.com')
      else {
        proceedTo = target
        void window.loadURL(target).finally(() => {
          proceedTo = ''
        })
      }
    })
    .catch(() => {
      explainingProvider = false
    })
}

/** `--allow-google` suspende a barreira: serve para tentar o login do Google
 *  de verdade (e para o dia em que a política dele mudar). Sem o flag, o app
 *  explica e oferece o caminho que funciona — o e-mail. */
const ALLOW_GOOGLE = process.argv.includes('--allow-google')

/** Domínios do Google (e do YouTube, que o fluxo de login usa): é para eles
 *  que os sinais do navegador são igualados aos do Chrome. */
const isGoogleHost = (host) =>
  /(^|\.)google\.com$/.test(host) || host === 'youtube.com' || host.endsWith('.youtube.com')

/** Vale para navegação normal e para pop-up de login. */
function guardProvider(url) {
  if (ALLOW_GOOGLE || url === proceedTo) return false
  return isBlockedProviderLogin(url)
}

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

  // `window.chrome` existe no Chrome e chega VAZIO no Electron — um dos jeitos
  // de um site detectar app embarcado. Completando com o que o Chrome real
  // expõe (app, csi, loadTimes), e só na página do Google: em outro lugar não
  // tem porquê. Fica aqui (e não no whenReady) porque depende da janela pronta.
  window.webContents.on('dom-ready', () => {
    try {
      const wc = window && window.webContents
      if (!wc || wc.isDestroyed()) return
      const u = new URL(wc.getURL())
      if (!isGoogleHost(u.hostname)) return
      void wc
        .executeJavaScript(`(() => {
          if (window.chrome && window.chrome.loadTimes) return 'ja tem'
          const now = Date.now() / 1000
          window.chrome = window.chrome || {}
          window.chrome.app = {
            isInstalled: false,
            InstallState: { DISABLED: 'disabled', INSTALLED: 'installed', NOT_INSTALLED: 'not_installed' },
            RunningState: { CANNOT_RUN: 'cannot_run', READY_TO_RUN: 'ready_to_run', RUNNING: 'running' },
            getDetails: () => null,
            getIsInstalled: () => false,
            installState: (cb) => { if (cb) cb('not_installed') },
            runningState: () => 'cannot_run',
          }
          window.chrome.csi = () => ({ startE: 0, onloadT: Date.now(), pageT: Date.now(), tran: 15 })
          window.chrome.loadTimes = () => ({
            requestTime: now, startLoadTime: now, commitLoadTime: now,
            finishDocumentLoadTime: now, finishLoadTime: now,
            firstPaintTime: now, firstPaintAfterLoadTime: 0,
            navigationType: 'Other', wasFetchedViaSpdy: true, wasNpnNegotiated: true,
            npnNegotiatedProtocol: 'h2', wasAlternateProtocolAvailable: false,
            connectionInfo: 'h2',
          })
          return 'pronto'
        })()`)
        .then((r) => log(`chrome shim (${u.hostname}): ${r}`))
        .catch((e) => log(`chrome shim falhou: ${e && e.message}`))
    } catch {
      /* diagnostico nunca pode derrubar a pagina */
    }
  })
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
  window.webContents.setUserAgent(browserLikeUA(window.webContents.getUserAgent()))

  // Alvos novos (pop-up de login, target=_blank): mesma origem ou do
  // Freebuff abrem em janela do app; o resto, no navegador do sistema.
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (guardProvider(url)) {
      explainProviderLogin(url)
      return { action: 'deny' }
    }
    if (!opensInApp(url)) {
      void shell.openExternal(url)
      return { action: 'deny' }
    }
    return { action: 'allow' }
  })

  // Navegação interna continua no app; sair da origem vai para o navegador.
  window.webContents.on('will-navigate', (event, url) => {
    if (guardProvider(url)) {
      event.preventDefault()
      explainProviderLogin(url)
      return
    }
    if (!opensInApp(url)) {
      event.preventDefault()
      void shell.openExternal(url)
    }
  })

  // Cinto e suspensório: o `will-navigate` acima cobre só o quadro principal.
  // Se algum dia o login entrar por iframe, esta barreira pega — e como a API
  // muda entre versões do Electron, tudo aqui é defensivo.
  window.webContents.on('will-frame-navigate', (event) => {
    try {
      const url = typeof event === 'string' ? event : event?.url
      const isMain = typeof event === 'string' ? true : event?.isMainFrame
      if (!url || isMain || !guardProvider(url)) return
      if (typeof event?.preventDefault === 'function') event.preventDefault()
      explainProviderLogin(url)
    } catch {
      /* API diferente nesta versão: o `will-navigate` já dá conta do quadro principal */
    }
  })

  // Pop-up de login (Google) nasce daqui: herda o mesmo UA disfarçado de
  // Chrome, senão o provedor vê o Electron de novo.
  window.webContents.on('did-create-window', (popup) => {
    popup.webContents.setUserAgent(browserLikeUA(popup.webContents.getUserAgent()))
    popup.webContents.setWindowOpenHandler(({ url }) => {
      // Pop-up abrindo outro pop-up: a mesma barreira de login do Google.
      if (guardProvider(url)) {
        explainProviderLogin(url)
        return { action: 'deny' }
      }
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

  // Com a client hint ligada, o próprio Chromium a (re)escreve DEPOIS do
  // gancho de cabeçalho — o remendo abaixo pegava só em navegações e os fetch
  // (onde mora o `batchexecute` que antecede a recusa) saíam com a marca
  // "Chromium" original. Desligando a client hint, nada a sobrescreve e o
  // remendo vira a única fonte: UA de Chrome + marcas de Chrome em tudo.
  app.commandLine.appendSwitch('disable-features', 'UserAgentClientHint,UserAgentClientHints')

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

    // O User-Agent já diz "Chrome/130", mas o Chromium do Electron manda nas
    // client hints só a marca "Chromium" e não responde aos avisos que o
    // Google pede (Accept-CH). É essa inconsistência — UA de Chrome, hints de
    // Chromium — que vira "esse navegador ou app pode não ser seguro".
    // Igualando as marcas e as versões às do Chrome de verdade, os dois sinais
    // passam a bater. Só para os domínios do Google: em outro lugar não mexe.
    const CH_UA = '"Chromium";v="130", "Google Chrome";v="130", "Not-A.Brand";v="24"'
    const CH_HINTS = {
      'Sec-CH-UA': CH_UA,
      'Sec-CH-UA-Full-Version-List': CH_UA,
      'Sec-CH-UA-Full-Version': '"130.0.6723.191"',
      'Sec-CH-UA-Platform': '"Windows"',
      'Sec-CH-UA-Platform-Version': '"15.0.0"',
      'Sec-CH-UA-Mobile': '?0',
      'Sec-CH-UA-Arch': '"x86"',
      'Sec-CH-UA-Bitness': '"64"',
      'Sec-CH-UA-Model': '""',
      'Sec-CH-UA-Wow64': '?0',
    }

    session.defaultSession.webRequest.onBeforeSendHeaders((details, callback) => {
      try {
        const u = new URL(details.url)
        if (isGoogleHost(u.hostname)) Object.assign(details.requestHeaders, CH_HINTS)
      } catch {
        /* remendo nunca pode derrubar o pedido */
      }
      callback({ requestHeaders: details.requestHeaders })
    })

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
