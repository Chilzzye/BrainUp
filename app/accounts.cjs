// Contas do app BrainUp — quem já entrou fica salvo, cada um com a SUA sessão.
//
// Por que partição: o Electron guarda cookies, localStorage e sessão por
// "partition". Uma partição por conta é o que permite trocar de conta no app
// SEM refazer login — o cookie de uma não sobrescreve o da outra. A lista de
// contas mora em `userData/accounts.json` (fora do site), justamente porque
// cada partição tem um localStorage isolado e nenhum deles enxerga os outros.
//
// Nada de senha/token aqui: só nome, e-mail, foto, sub e a partição. O login
// continua sendo feito pelo Freebuff, do lado do servidor.
const crypto = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')

const { app, session } = require('electron')

const MAX_ACCOUNTS = 6
/** Partição limpa usada só enquanto se entra uma conta NOVA (vê o login). */
const PENDING = 'persist:brainup-nova'
/** Partição nomeada de uma conta. O slug evita caracteres ilegíveis em disco. */
const partitionFor = (sub) => `persist:brainup-${slug(sub)}`
/** Partição do Electron para "sem conta escolhida ainda" (a herdada do app). */
const DEFAULT = ''

const siteHost = () => {
  try {
    return new URL(process.env.BRAINUP_START_URL || 'https://site-2cc95f027eb5443385a819e2d688ada4.freebuff.page').hostname
  } catch {
    return ''
  }
}

function slug(sub) {
  const clean = String(sub).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 48)
  if (clean) return clean
  return crypto.createHash('sha1').update(String(sub)).digest('hex').slice(0, 16)
}

function file() {
  return path.join(app.getPath('userData'), 'accounts.json')
}

/** Estado do arquivo: `{ current, accounts }`. Estado corrompido vira vazio —
 *  um accounts.json torto nunca pode impedir o app de abrir. */
function readState() {
  const vazio = { current: null, accounts: [] }
  try {
    const parsed = JSON.parse(fs.readFileSync(file(), 'utf8'))
    if (!parsed || typeof parsed !== 'object') return vazio
    const accounts = Array.isArray(parsed.accounts)
      ? parsed.accounts
          .filter((a) => a && typeof a.sub === 'string' && a.sub.trim())
          .map((a) => ({
            sub: String(a.sub).slice(0, 128),
            name: typeof a.name === 'string' ? a.name.slice(0, 80) : undefined,
            email: typeof a.email === 'string' ? a.email.slice(0, 120) : undefined,
            picture: typeof a.picture === 'string' ? a.picture.slice(0, 512) : undefined,
            lastUsed: Number(a.lastUsed) || 0,
            partition: a.partition === DEFAULT || a.partition === PENDING ? a.partition : partitionFor(String(a.sub)),
          }))
          .slice(0, MAX_ACCOUNTS)
      : []
    const current = typeof parsed.current === 'string' && parsed.current.trim() ? String(parsed.current).slice(0, 128) : null
    return { current: accounts.some((a) => a.sub === current) ? current : null, accounts }
  } catch {
    return vazio
  }
}

function writeState(state) {
  try {
    const destino = file()
    const tmp = `${destino}.tmp`
    fs.writeFileSync(tmp, `${JSON.stringify(state, null, 2)}\n`, 'utf8')
    fs.renameSync(tmp, destino)
  } catch (error) {
    console.error('accounts: falha ao gravar', error)
  }
}

const sessionOf = (partition) => (partition ? session.fromPartition(partition) : session.defaultSession)

function state() {
  return readState()
}

/** Sumário sincronizado para a ponte (sendSync): o que a interface lê. */
function summary() {
  const s = readState()
  return { current: s.current, accounts: s.accounts.map(({ partition, ...resto }) => resto) }
}

function partitionAtual(current) {
  const s = readState()
  const conta = s.accounts.find((a) => a.sub === (current ?? s.current))
  return conta ? conta.partition : DEFAULT
}

/** Quem pertence a quem: o cookie só é copiado se for do site ou do Freebuff —
 *  nunca dados de terceiros (Google etc.). */
function nossaCookie(domain) {
  const d = String(domain || '').replace(/^\./, '').toLowerCase()
  if (!d) return false
  return d === siteHost() || d.endsWith(`.${siteHost()}`) || d === 'freebuff.com' || d.endsWith('.freebuff.com')
}

/**
 * Copia os cookies de uma partição para outra (migração/login em conta nova).
 * NÃO apaga a origem: se algo faltar, a sessão antiga continua de pé e o app
 * pode voltar para ela. Devolve quantos cookies passaram.
 */
async function copyCookies(fromPartition, toPartition) {
  if (fromPartition === toPartition) return 0
  const from = sessionOf(fromPartition)
  const to = sessionOf(toPartition)
  const cookies = await from.cookies.get({})
  let passou = 0
  for (const c of cookies) {
    if (!nossaCookie(c.domain)) continue
    const url = `${c.secure ? 'https' : 'http'}://${String(c.domain || '').replace(/^\./, '')}${c.path || '/'}`
    try {
      await to.cookies.set({
        url,
        name: c.name,
        value: c.value,
        domain: c.domain,
        path: c.path || '/',
        secure: c.secure,
        httpOnly: c.httpOnly,
        ...(c.expirationDate ? { expirationDate: c.expirationDate } : {}),
        ...(c.sameSite && c.sameSite !== 'unspecified' ? { sameSite: c.sameSite } : {}),
      })
      passou += 1
    } catch (error) {
      console.error(`accounts: cookie ${c.name} não copiado (${error})`)
    }
  }
  return passou
}

/** Zera a partição temporária de "conta nova" depois que o login concluiu. */
async function clearPending() {
  try {
    await sessionOf(PENDING).clearStorageData({ storages: ['cookies', 'localstorage'] })
  } catch (error) {
    console.error(`accounts: falha ao limpar partição temporária (${error})`)
  }
}

/**
 * Registra a conta que acabou de aparecer na janela `fromPartition`.
 * - primeira conta do app → fica na partição herdada (o login existente não se
 *   perde, sem recarregar nada);
 * - qualquer outra situação → recebe partição própria e os cookies são
 *   copiados de onde a janela estava rodando.
 * Devolve `{ partition, recreate }` — a janela só precisa ser recriada quando
 * a partição muda.
 */
async function report(account, fromPartition) {
  const sub = String(account?.sub || '').slice(0, 128)
  if (!sub) return { ok: false, recreate: false }

  const s = readState()
  const agora = Date.now()
  const existente = s.accounts.find((a) => a.sub === sub)
  const algumaNaDefault = s.accounts.some((a) => a.partition === DEFAULT)
  const alvo = existente ? existente.partition : fromPartition === DEFAULT && !algumaNaDefault ? DEFAULT : partitionFor(sub)

  const entry = {
    sub,
    name: account.name ? String(account.name).slice(0, 80) : existente?.name,
    email: account.email ? String(account.email).slice(0, 120) : existente?.email,
    picture: account.picture ? String(account.picture).slice(0, 512) : existente?.picture,
    lastUsed: agora,
    partition: alvo,
  }

  // O /me responde em toda tela — sem esta economia o arquivo seria regravado
  // a cada pintura e a "última utilização" perderia o sentido.
  const igual =
    existente &&
    s.current === sub &&
    existente.name === entry.name &&
    existente.email === entry.email &&
    existente.picture === entry.picture &&
    existente.partition === entry.partition &&
    agora - (existente.lastUsed || 0) < 5 * 60_000
  if (igual) return { ok: true, partition: alvo, recreate: false }

  const outros = s.accounts.filter((a) => a.sub !== sub)
  writeState({ current: sub, accounts: [entry, ...outros].slice(0, MAX_ACCOUNTS) })

  if (alvo === fromPartition) return { ok: true, partition: alvo, recreate: false }
  const passou = await copyCookies(fromPartition, alvo)
  if (fromPartition === PENDING) void clearPending()
  return { ok: true, partition: alvo, recreate: true, migrados: passou }
}

/** Troca para uma conta já salva: a janela passa para a partição dela. */
function switchTo(sub) {
  const s = readState()
  const conta = s.accounts.find((a) => a.sub === sub)
  if (!conta) return { ok: false }
  writeState({ current: sub, accounts: s.accounts.map((a) => (a.sub === sub ? { ...a, lastUsed: Date.now() } : a)) })
  return { ok: true, partition: conta.partition }
}

/** "Entrar com outra conta": janela em partição limpa, sem derrubar nenhuma. */
function startAdd() {
  const s = readState()
  writeState({ ...s, current: null })
  return { ok: true, partition: PENDING }
}

/** Tira a conta da lista e apaga a sessão que dela restou na partição. */
async function forget(sub) {
  const s = readState()
  const conta = s.accounts.find((a) => a.sub === sub)
  if (!conta) return { ok: false }
  const restantes = s.accounts.filter((a) => a.sub !== sub)
  writeState({ current: s.current === sub ? null : s.current, accounts: restantes })
  if (conta.partition === PENDING) return { ok: true }
  try {
    await sessionOf(conta.partition).clearStorageData({ storages: ['cookies', 'localstorage'] })
  } catch (error) {
    console.error(`accounts: falha ao apagar a sessão de ${sub} (${error})`)
  }
  return { ok: true }
}

module.exports = { state, summary, partitionAtual, report, switchTo, startAdd, forget, partitionFor, PENDING, DEFAULT }
