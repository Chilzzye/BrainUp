// Processo principal do app BrainUp (Electron).
//
// Estratégia deliberada: a janela carrega o SITE PUBLICADO, não um bundle
// local. Assim login do Freebuff, sessão por cookie, a trava de origem (403)
// e toda a API continuam exatamente como estão — o site não muda nada.
//
// Trocar de ambiente: `bun run start -- --preview` abre o preview em vez da
// produção.
const { app, BrowserWindow, Menu, clipboard, dialog, ipcMain, shell, session } = require('electron')
const fs = require('node:fs')
const path = require('node:path')

// Contas salvas (uma sessão por conta) — ver accounts.cjs.
const contas = require('./accounts.cjs')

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
/** Partição em que a janela atual está rodando: de onde a próxima cópia de
 *  cookies sai quando a conta muda. Na abertura já vai para a partição da
 *  última conta — é isso que mantém o login ao reabrir o app. */
let particaoAtual = contas.partitionAtual()

/** Ponte do site → processo principal (ver preload.js). */
ipcMain.on('brainup:state', (event) => {
  event.returnValue = contas.summary()
})

/** Recria a janela na partição pedida. A partição não muda em janela viva —
 *  é trocar de conta = janela nova, com o site recarregado. */
function abrirEm(particao) {
  if (particao === particaoAtual && window) return
  const antiga = window
  // A nova janela nasce PRIMEIRO: destruir a antiga antes disso esvazia a
  // janela do app e dispara `window-all-closed` → o app fecharia no meio da
  // troca de conta.
  createWindow(particao)
  if (antiga && antiga !== window) {
    try {
      antiga.destroy()
    } catch (error) {
      log(`troca: janela antiga não fechou (${error})`)
    }
  }
  if (window && !window.isVisible()) window.show()
}

ipcMain.handle('brainup:report', async (_event, account) => {
  try {
    const r = await contas.report(account, particaoAtual)
    if (r.ok) {
      log(`conta registrada: ${String(account?.sub || '').slice(0, 12)}… (${r.migrados ?? 0} cookies${r.recreate ? ', trocando de janela' : ''})`)
      if (r.recreate) abrirEm(r.partition)
      atualizarMenu()
    }
    return r
  } catch (error) {
    log(`conta: falha ao registrar (${error})`)
    return { ok: false }
  }
})

ipcMain.handle('brainup:switch', async (_event, sub) => {
  const r = contas.switchTo(sub)
  if (r.ok) {
    log(`troca de conta → ${String(sub).slice(0, 12)}…`)
    abrirEm(r.partition)
    atualizarMenu()
  }
  return r
})

ipcMain.handle('brainup:add', async () => {
  const r = contas.startAdd()
  log('nova conta: janela em partição limpa')
  abrirEm(r.partition)
  atualizarMenu()
  return r
})

ipcMain.handle('brainup:forget', async (_event, sub) => {
  const r = await contas.forget(sub)
  log(`conta esquecida: ${String(sub).slice(0, 12)}…`)
  atualizarMenu()
  return r
})

function createWindow(particao = particaoAtual) {
  particaoAtual = particao
  const nova = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: '#f6f6fa',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      // Nada de Node na página: o site continua sendo só um site. O preload é
      // a única ponte, e ela expõe só as contas.
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: path.join(__dirname, 'preload.js'),
      // Cada conta na sua partição = a sessão de uma não apaga a da outra.
      ...(particao ? { partition: particao } : {}),
    },
  })

  window = nova
  nova.once('ready-to-show', () => nova.show())
  keepAlive(nova.webContents, 'janela principal')
  // O site publicado pode não conhecer a ponte (a versão nova do site é um
  // deploy separado), então quem registra a conta é o app: pergunta o /api/me
  // depois de cada carga. É também isso que conclui a migração da sessão para
  // a partição da conta — a segunda carga já sai da partição certa.
  nova.webContents.on('did-finish-load', () => void reportarConta())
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
    if (!nova.isDestroyed() && !nova.isVisible()) nova.show()
  }, 3000)
  // Só limpa a referência se esta janela ainda é a atual: durante uma troca
  // de conta a antiga é destruída com a nova já viva.
  nova.on('closed', () => {
    if (window === nova) window = null
  })

  // Site inacessível (502, queda da rede): em vez da página de erro do
  // provedor, um aviso com botão de tentar de novo.
  let loadOffered = false
  window.webContents.on('did-fail-load', (_event, code, description, _url, isMainFrame) => {
    if (!isMainFrame || code === -3 || loadOffered || nova.isDestroyed()) return // -3 = navegação cancelada
    loadOffered = true
    log(`did-fail-load: ${code} ${description}`)
    void dialog
      .showMessageBox(nova, {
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
        if (response === 0 && !nova.isDestroyed()) void nova.loadURL(START_URL)
      })
      .catch(() => {
        loadOffered = false
      })
  })

  // Alvos novos (pop-up de login, target=_blank): mesma origem ou do
  // Freebuff abrem em janela do app; o resto, no navegador do sistema.
  nova.webContents.setWindowOpenHandler(({ url }) => {
    if (!opensInApp(url)) {
      void shell.openExternal(url)
      return { action: 'deny' }
    }
    return { action: 'allow' }
  })

  // Navegação interna continua no app; sair da origem vai para o navegador.
  nova.webContents.on('will-navigate', (event, url) => {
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
  nova.webContents.on('did-create-window', (popup) => {
    popup.webContents.setWindowOpenHandler(({ url }) => {
      if (!opensInApp(url)) {
        void shell.openExternal(url)
        return { action: 'deny' }
      }
      return { action: 'allow' }
    })
  })

  void nova.loadURL(START_URL)
}

/** Pergunta ao site quem está logado e registra a conta no app. Roda depois
 *  de cada carga — é ela que conclui a migração da sessão para a partição da
 *  conta (a segunda carga já nasce na partição certa). */
async function reportarConta() {
  if (!window) return
  try {
    const me = await window.webContents.executeJavaScript(
      `fetch('/api/me', { headers: { accept: 'application/json' } })
         .then((r) => (r.ok ? r.json() : null))
         .catch(() => null)`,
    )
    const user = me?.user
    if (!user?.sub) return // sem sessão: tela de login, nada a registrar
    const r = await contas.report(
      { sub: user.sub, name: user.name, email: user.email, picture: user.picture },
      particaoAtual,
    )
    if (!r.ok) return
    log(
      `conta no app: ${user.name || user.email || String(user.sub).slice(0, 12)}…` +
        ` (${r.migrados ?? 0} cookies${r.recreate ? ', trocando de janela' : ''})`,
    )
    if (r.recreate) {
      abrirEm(r.partition)
      return
    }
    atualizarMenu()
  } catch (error) {
    log(`conta: falha ao registrar (${error})`)
  }
}

/** Menu inteiro como função: só a seção "Conta" muda, mas ela muda sempre
 *  que a conta ativa troca — por isso o menu é reconstruído, não editado. */
function atualizarMenu() {
  const { current, accounts } = contas.state()
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: 'Conta',
        submenu: [
          ...accounts.map((a) => ({
            label: `${a.sub === current ? '✓  ' : '    '}${a.name || a.email || 'Conta'}`,
            click: () => {
              const r = contas.switchTo(a.sub)
              if (r.ok) {
                log(`menu: troca de conta → ${a.sub.slice(0, 12)}…`)
                abrirEm(r.partition)
              }
            },
          })),
          ...(accounts.length ? [{ type: 'separator' }] : []),
          {
            label: 'Entrar com outra conta…',
            click: () => {
              log('menu: nova conta (partição limpa)')
              abrirEm(contas.startAdd().partition)
            },
          },
        ],
      },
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
    // link de acesso), o item que conclui o login a partir do e-mail e o
    // seletor de contas — montado de novo a cada troca de conta.
    atualizarMenu()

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
