import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'

import { Lock, Moon, Plus, Sun } from 'lucide-react'

import { INTERESTS, SCHOOL_YEARS, THEMES, subjectsForYear, type ConsentRecord, type SchoolYear, type TextSize } from '../../shared/types'
import { SCHOOL_OPTIONS } from '../../shared/schools'
import { Avatar, Badge, Button, ConfirmDialog, Dialog, Field, Input, Select, useToast } from '../components/ui'
import { addAccount, forgetAccount, isNativeApp, listAccounts, switchToAccount, type KnownAccount } from '../lib/accounts'
import { ApiError, api, useApiMutation, useMe, useMyClasses, useRewards } from '../lib/api'
import { cx } from '../lib/cx'

/** Which school year a Turma refers to: the exact label ("7º ano") or with
 *  the class section kept ("9º ano B", "9º ano-B"). Null when it names no year. */
function yearIdForClassName(className: string): SchoolYear | null {
  const match = SCHOOL_YEARS.find((y) => {
    if (!className.startsWith(y.label)) return false
    const rest = className.slice(y.label.length)
    return rest === '' || !/[\p{L}\p{N}]/u.test(rest[0])
  })
  return match?.id ?? null
}

/** Sign-in link that forces the Freebuff login screen again — how a different
 *  account is entered (or a new one added) from the switcher panel. */
const signInUrl = (returnTo: string) => `/auth/freebuff/signin?returnTo=${encodeURIComponent(returnTo)}&prompt=login`

// O painel "Status das IAs" saiu da interface: era informação de quem cuida
// do app (modelo, latência, código de erro, segredo ausente) parada na tela de
// quem estuda. O mesmo diagnóstico continua em GET /api/ai/providers, sem
// sessão de admin nenhuma — é o que scripts/aiFailoverCheck.ts consulta.

/** Corpo do arquivo de backup (GET /account/export). */
type BackupPayload = { format: string; exportedAt?: number; tables: Record<string, unknown[]> }

/** Evento do Chrome que permite instalar o PWA (o tipo padrão do TS não o
 *  tem; o iOS Safari não dispara — lá o caminho é a página de download). */
type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }

/** Linha "Instalar app" das Configurações. Diferente do card do Início, ela
 *  não some quando a instalação é recusada: quem procurou a opção aqui
 *  precisa encontrá-la. Sem evento de instalação (iOS, navegador sem suporte),
 *  a linha aponta para /baixar, que tem o APK e o passo a passo. */
function InstallRow() {
  const [evt, setEvt] = useState<InstallPromptEvent | null>(null)
  const installed = isNativeApp() || window.matchMedia('(display-mode: standalone)').matches
  useEffect(() => {
    const onPrompt = (event: Event) => {
      event.preventDefault()
      setEvt(event as InstallPromptEvent)
    }
    window.addEventListener('beforeinstallprompt', onPrompt)
    return () => window.removeEventListener('beforeinstallprompt', onPrompt)
  }, [])
  const detail = installed
    ? 'Este dispositivo já abre a BrainUp como aplicativo.'
    : evt
      ? 'Abre como aplicativo, com o ícone na tela e sem barra do navegador.'
      : 'Este navegador não instala direto — na página de download tem o APK do celular e o instalador do computador.'
  return (
    <div className="flex items-center gap-3 p-4">
      <span className="min-w-0 flex-1">
        <span className="block text-[13.5px] font-medium">Instalar app</span>
        <span className="block text-[12.5px] text-muted">{detail}</span>
      </span>
      {installed ? (
        <span className="inline-flex h-9 shrink-0 select-none items-center justify-center whitespace-nowrap rounded-control bg-accent-soft px-3.5 text-[13.5px] font-semibold text-accent">
          Instalado
        </span>
      ) : evt ? (
        <Button
          onClick={async () => {
            await evt.prompt()
            const { outcome } = await evt.userChoice
            if (outcome !== 'accepted') localStorage.setItem('brainup-install-dismissed', '1')
            setEvt(null)
          }}
        >
          Instalar
        </Button>
      ) : (
        <Link
          to="/baixar"
          className="inline-flex h-9 shrink-0 select-none items-center justify-center whitespace-nowrap rounded-control border border-line-strong bg-surface px-3.5 text-[13.5px] font-medium shadow-[0_1px_1px_rgb(20_20_24/0.04)]"
        >
          Baixar
        </Link>
      )}
    </div>
  )
}

export function Settings() {
  const { data: me } = useMe()
  const { data: rewards } = useRewards()
  const toast = useToast()
  const [confirm, setConfirm] = useState<'reset' | 'clear' | 'account' | 'import' | null>(null)
  // Backup: arquivo escolhido, esperando a confirmação para restaurar.
  const [pendingBackup, setPendingBackup] = useState<BackupPayload | null>(null)
  const backupInput = useRef<HTMLInputElement>(null)
  const [identification, setIdentification] = useState({ school: '', className: '', number: '' })
  const [newExtra, setNewExtra] = useState('')
  const [switcher, setSwitcher] = useState(false)
  // Consentimento de responsável (menores): ver, registrar e remover.
  const [guardianOpen, setGuardianOpen] = useState(false)
  const [guardianName, setGuardianName] = useState('')
  const [guardianEmail, setGuardianEmail] = useState('')
  const [guardianLink, setGuardianLink] = useState<'email' | 'other'>('email')
  const { data: consent } = useQuery({
    queryKey: ['consent'],
    queryFn: () => api<{ guardian: ConsentRecord | null }>('/me/consent'),
    staleTime: 60_000,
  })
  const saveGuardian = useApiMutation(
    (body: { guardianName: string; guardianEmail: string; guardianLink: 'email' | 'other'; confirm: boolean }) =>
      api<{ ok: boolean }>('/me/consent', { method: 'PUT', json: body }),
    ['consent'],
    {
      onSuccess: () => {
        setGuardianOpen(false)
        toast('Autorização do responsável registrada')
      },
    },
  )
  const removeGuardian = useApiMutation(() => api<{ ok: boolean }>('/me/consent', { method: 'DELETE' }), ['consent'], {
    onSuccess: () => toast('Registro do responsável removido'),
  })
  const [known, setKnown] = useState<KnownAccount[]>([])
  // QR da turma do professor: o link /settings?codigo=XXXXXX já chega preenchido.
  const [search] = useSearchParams()
  const qrCode = (search.get('codigo') ?? '').trim().toUpperCase().slice(0, 8)
  const [classCode, setClassCode] = useState(qrCode)
  // Sua turma: vínculo com o professor pelo código de 6 caracteres.
  const { data: myClasses } = useMyClasses()
  const joinClass = useApiMutation(
    (code: string) => api<{ school: string; className: string }>('/me/class-join', { method: 'POST', json: { code } }),
    ['myClasses', 'me'],
    {
      onSuccess: (result) => {
        setClassCode('')
        toast(`Você entrou na turma ${result.className}${result.school ? ` · ${result.school}` : ''}`)
      },
    },
  )
  const savedIdentification = me?.identification
  // Prefill from the server on load and after each save (server wins).
  useEffect(() => {
    if (savedIdentification) setIdentification({ ...savedIdentification })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedIdentification?.school, savedIdentification?.className, savedIdentification?.number])
  const keys = ['me', 'decks', 'deck', 'stats']
  const reset = useApiMutation(() => api('/account/reset', { method: 'POST' }), keys, {
    onSuccess: () => {
      setConfirm(null)
      toast('Baralhos de exemplo restaurados')
    },
  })
  const clear = useApiMutation(() => api('/account/data', { method: 'DELETE' }), keys, {
    onSuccess: () => {
      setConfirm(null)
      toast('Biblioteca limpa')
    },
  })
  const importBackup = useApiMutation(
    (payload: BackupPayload) => api<{ ok: boolean }>('/account/import', { method: 'POST', json: payload }),
    keys,
    {
      onSuccess: () => {
        setConfirm(null)
        setPendingBackup(null)
        toast('Backup restaurado — recarregando…')
        // Tudo mudou de uma vez: recarrega para zerar as caches do app inteiro.
        window.location.reload()
      },
    },
  )

  /** Baixa tudo o que é desta conta em um .json. */
  async function downloadBackup() {
    try {
      const backup = await api<BackupPayload>('/account/export')
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `brainup-backup-${new Date().toISOString().slice(0, 10)}.json`
      link.click()
      URL.revokeObjectURL(url)
      toast('Backup baixado')
    } catch (error) {
      toast(error instanceof ApiError ? error.message : 'Não foi possível baixar o backup agora.')
    }
  }

  /** Lê o arquivo escolhido e só restaura depois da confirmação. */
  async function pickBackup(file: File | undefined) {
    if (!file) return
    try {
      const parsed = JSON.parse(await file.text()) as BackupPayload
      if (parsed?.format !== 'brainup-backup-1' || typeof parsed.tables !== 'object' || parsed.tables === null || Array.isArray(parsed.tables)) {
        throw new Error('formato')
      }
      setPendingBackup(parsed)
      setConfirm('import')
    } catch {
      toast('Arquivo inválido: não é um backup da BrainUp')
    }
  }
  const pickTheme = useApiMutation((themeId: string) => api('/me/theme', { method: 'PUT', json: { themeId } }), ['me'], {
    onSuccess: () => toast('Tema atualizado'),
  })
  // Temas premium: comprar com pontos na hora e já aplicar.
  const buyTheme = useApiMutation((themeId: string) => api('/rewards/buy', { method: 'POST', json: { itemId: themeId } }), ['rewards', 'me'], {
    onSuccess: (_result, themeId) => {
      toast('Tema comprado com pontos')
      pickTheme.mutate(themeId)
    },
  })
  const pickAppearance = useApiMutation((appearance: string) => api('/me/appearance', { method: 'PUT', json: { appearance } }), ['me'])
  const saveAccess = useApiMutation(
    (patch: { textSize?: TextSize; easyRead?: boolean; highContrast?: boolean }) =>
      api<{ textSize: TextSize; easyRead: boolean; highContrast: boolean }>('/me/accessibility', { method: 'PUT', json: patch }),
    ['me'],
  )
  const pickInterests = useApiMutation((interests: string[]) => api('/me/interests', { method: 'PUT', json: { interests } }), ['me'])
  const saveExtras = useApiMutation((interests: string[]) => api('/me/extra-interests', { method: 'PUT', json: { interests } }), ['me'])
  const pickDifficulties = useApiMutation((difficulties: string[]) => api('/me/difficulties', { method: 'PUT', json: { difficulties } }), ['me'])
  const pickYear = useApiMutation((schoolYear: SchoolYear) => api('/me/year', { method: 'PUT', json: { schoolYear } }), ['me'])
  const saveIdentification = useApiMutation(
    (next: { school: string; className: string; number: string }) =>
      api<{ identification: typeof next }>('/me/identification', { method: 'PUT', json: next }),
    ['me'],
    {
      onSuccess: (result) => {
        toast('Identificação salva')
        // A Turma diz o ano: "9º ano" ou "9º ano B" move a grade "Em qual ano você está".
        const yearId = yearIdForClassName(result.identification.className)
        if (yearId && yearId !== me?.schoolYear) pickYear.mutate(yearId)
      },
    },
  )
  const makeBase = useApiMutation(() => api<{ created: number }>('/me/base-decks', { method: 'POST' }), ['decks', 'stats'], {
    onSuccess: (result) => toast(result.created > 0 ? `${result.created} baralho${result.created === 1 ? '' : 's'} criado${result.created === 1 ? '' : 's'} com o conteúdo do seu ano` : 'Seus baralhos-base já estão prontos'),
  })
  const deleteAccount = useApiMutation(() => api('/account', { method: 'DELETE' }), keys, {
    onSuccess: () => {
      setConfirm(null)
      // Freebuff session: end it so the next person starts at the login screen.
      if (me?.capabilities.auth === 'freebuff') {
        void fetch('/auth/freebuff/signout', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: 'returnTo=%2F',
          credentials: 'same-origin',
        }).finally(() => window.location.assign('/'))
        return
      }
      // Development user: reload — the server recreates a brand-new account.
      window.location.assign('/')
    },
  })
  if (!me) return null
  const isTeacher = me.role === 'teacher'
  // Seções de estudante: só na conta de aluno — professor e responsável não
  // têm turma própria, perfil de estudo nem biblioteca para limpar.
  const isStudent = me.role === 'student'
  const yearInfo = SCHOOL_YEARS.find((y) => y.id === me.schoolYear)
  // Identification is select-only (no free typing): the saved value stays as
  // its own option so older accounts never lose what they already had.
  const schoolOptions = [identification.school, ...SCHOOL_OPTIONS].filter((value, index, all) => value && all.indexOf(value) === index)
  const classOptions = [identification.className, ...SCHOOL_YEARS.map((y) => y.label)].filter((value, index, all) => value && all.indexOf(value) === index)

  return (
    <div className="mx-auto max-w-[640px]">
      <h1 className="text-[26px] font-bold tracking-[-0.02em]">Configurações</h1>

      <section className="mt-8">
        <h2 className="text-[14px] font-semibold">Conta</h2>
        <div className="mt-3 flex items-center gap-4 rounded-card bg-surface p-4 shadow-card">
          <Avatar name={me.user.name ?? me.user.email ?? 'Você'} hue={205} src={me.user.picture} size={48} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-medium">{me.user.name ?? 'Sessão ativa'}</p>
            {me.user.email && <p className="truncate text-[13px] text-muted">{me.user.email}</p>}
          </div>
          {me.capabilities.auth === 'freebuff' ? (
            <div className="flex shrink-0 gap-2">
              <Button
                onClick={() => {
                  setKnown(listAccounts())
                  setSwitcher(true)
                }}
              >
                Trocar de conta
              </Button>
              <form method="post" action="/auth/freebuff/signout">
                <input type="hidden" name="returnTo" value="/" />
                <Button type="submit" variant="danger">Sair</Button>
              </form>
            </div>
          ) : (
            <Badge tone="warning">Usuário de desenvolvimento</Badge>
          )}
        </div>
        {me.capabilities.auth === 'development' && <p className="mt-2 text-[12.5px] text-faint">Esta sessão é de desenvolvimento: o login com Freebuff ainda não foi configurado.</p>}
        {isTeacher && (
          <p className="mt-2 rounded-tile bg-accent-soft px-3 py-2 text-[12.5px] text-accent">
            Conta de professor{me.registry ? ` · registro ${me.registry}` : ''} — você usa o painel em /professor.
          </p>
        )}
      </section>

      {isStudent && (
      <section className="mt-8">
        <h2 className="text-[14px] font-semibold">Sua turma</h2>
        <p className="mt-0.5 text-[12.5px] text-muted">Entrou na turma do professor pelo código? Aqui dá para ver e sair. Quem tem a mesma escola e turma na identificação já aparece no painel do professor automaticamente.</p>
        <div className="mt-3 rounded-card bg-surface p-4 shadow-card">
          {(myClasses?.items.length ?? 0) > 0 && (
            <div className="mb-3 flex flex-wrap gap-2">
              {myClasses!.items.map((klass) => (
                <span key={klass.id} className="inline-flex items-center gap-1.5 rounded-control bg-accent-soft pl-3.5 pr-2 text-[13px] font-medium text-accent">
                  {klass.className} · {klass.school}
                  <button
                    type="button"
                    aria-label={`Sair da turma ${klass.className}`}
                    onClick={() => void api(`/me/classes/${klass.id}`, { method: 'DELETE' }).then(() => window.location.reload())}
                    className="grid size-5 place-items-center rounded-full text-accent/70 transition-colors hover:bg-accent/15 hover:text-accent"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault()
              if (classCode.trim().length >= 4) joinClass.mutate(classCode.trim())
            }}
          >
            <Field label="Código da turma">
              <Input
                value={classCode}
                onChange={(e) => setClassCode(e.target.value.toUpperCase().replace(/\s+/g, ''))}
                placeholder="6 letras e números"
                maxLength={6}
                className="w-[190px] tracking-[0.2em]"
              />
            </Field>
            <Button type="submit" variant="primary" disabled={classCode.trim().length < 4 || joinClass.isPending}>
              {joinClass.isPending ? 'Entrando…' : 'Entrar na turma'}
            </Button>
          </form>
          {joinClass.error && <p className="mt-2 text-[13px] text-danger">{joinClass.error.message}</p>}
          {qrCode && !joinClass.isSuccess && (
            <p className="mt-2 text-[12.5px] text-accent">Código carregado do QR da turma — é só entrar.</p>
          )}
        </div>
      </section>
      )}

      {isStudent && (
      <section className="mt-8">
        <h2 className="text-[14px] font-semibold">Identificação do estudante</h2>
        <p className="mt-0.5 text-[12.5px] text-muted">Sua carteirinha de aluno: preencha como consta na escola. Os dados ficam salvos só nesta conta.</p>
        <form
          className="mt-3 rounded-card bg-surface p-4 shadow-card"
          onSubmit={(event) => {
            event.preventDefault()
            saveIdentification.mutate(identification)
          }}
        >
          <div className="flex items-center gap-3 rounded-tile bg-accent-soft/60 p-3">
            <img src="/logo.png" alt="" className="size-10 shrink-0 rounded-[12px]" />
            <div className="min-w-0">
              <p className="truncate text-[14.5px] font-semibold">{me.user.name ?? 'Estudante BrainUp'}</p>
              <p className="truncate text-[12.5px] text-muted">
                {yearInfo ? `${yearInfo.label} · ${yearInfo.stage}` : 'Ano escolar não informado'}
              </p>
            </div>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <Field label="Escola">
              <Select value={identification.school} onChange={(e) => setIdentification({ ...identification, school: e.target.value })}>
                <option value="">Escolha a escola</option>
                {schoolOptions.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Turma">
              <Select value={identification.className} onChange={(e) => setIdentification({ ...identification, className: e.target.value })}>
                <option value="">Escolha o ano</option>
                {classOptions.map((label) => (
                  <option key={label} value={label}>
                    {label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Matrícula">
              <Input value={identification.number} onChange={(e) => setIdentification({ ...identification, number: e.target.value })} placeholder="Nº de matrícula" maxLength={80} />
            </Field>
          </div>
          <div className="mt-4 flex items-center justify-between gap-3 border-t border-line pt-4">
            <span className="text-[12px] text-faint">Pode deixar em branco o que não quiser usar.</span>
            <Button type="submit" variant="primary" disabled={saveIdentification.isPending}>
              {saveIdentification.isPending ? 'Salvando…' : 'Salvar'}
            </Button>
          </div>
        </form>
      </section>
      )}

      {isStudent && (
      <section className="mt-8">
        <h2 className="text-[14px] font-semibold">Seu perfil</h2>
        <p className="mt-0.5 text-[12.5px] text-muted">Ano, interesses e dificuldades alimentam seus baralhos-base, recomendações e o assistente de IA.</p>
        <div className="mt-3 rounded-card bg-surface p-4 shadow-card">
          <p className="text-[13px] font-medium">Em qual ano você está</p>
          <div className="mt-2.5 grid grid-cols-3 gap-2 sm:grid-cols-4">
            {SCHOOL_YEARS.map((item) => {
              const active = me.schoolYear === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={active}
                  disabled={pickYear.isPending}
                  onClick={() => {
                  pickYear.mutate(item.id)
                  // Sincroniza a Turma com o ano clicado quando elas divergem.
                  if (yearIdForClassName(identification.className) !== item.id) {
                    const next = { ...identification, className: item.label }
                    setIdentification(next)
                    saveIdentification.mutate(next)
                  }
                }}
                  className={cx('rounded-control border px-2.5 py-2 text-left transition-colors', active ? 'border-accent bg-accent-soft' : 'border-line-strong bg-surface hover:border-accent/50')}
                >
                  <span className="block text-[13px] font-medium">{item.label}</span>
                  <span className="mt-0.5 block truncate text-[11px] text-faint">{item.stage.replace('Ensino ', '')}</span>
                </button>
              )
            })}
          </div>
          <p className="mt-5 text-[13px] font-medium">O que você gosta de estudar</p>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {INTERESTS.map((name) => {
              const on = me.interests.includes(name)
              return (
                <button
                  key={name}
                  type="button"
                  aria-pressed={on}
                  disabled={pickInterests.isPending}
                  onClick={() => pickInterests.mutate(on ? me.interests.filter((i) => i !== name) : [...me.interests, name])}
                  className={cx('h-9 rounded-control px-3.5 text-[13.5px] font-medium transition-colors', on ? 'bg-accent text-white' : 'border border-line-strong bg-surface text-muted hover:text-fg')}
                >
                  {name}
                </button>
              )
            })}
          </div>
          <p className="mt-5 text-[13px] font-medium">Games, músicas, artes e outros gostos</p>
          <p className="mt-0.5 text-[12px] text-faint">Escreva o que você gosta — nomes de games, bandas, animes, filmes, esportes. Vira recomendação de livros e deixa a IA mais seu.</p>
          <form
            className="mt-2.5 flex gap-2"
            onSubmit={(event) => {
              event.preventDefault()
              const label = newExtra.trim()
              const current = me.extraInterests ?? []
              if (!label || current.length >= 24) return
              setNewExtra('')
              if (current.some((item) => item.toLowerCase() === label.toLowerCase())) return
              saveExtras.mutate([...current, label])
            }}
          >
            <Input value={newExtra} onChange={(e) => setNewExtra(e.target.value)} placeholder="Ex.: Minecraft, Alok, Harry Potter…" maxLength={40} />
            <Button type="submit" variant="primary" disabled={saveExtras.isPending || !newExtra.trim()}>
              Adicionar
            </Button>
          </form>
          {(me.extraInterests ?? []).length > 0 && (
            <div className="mt-2.5 flex flex-wrap gap-2">
              {(me.extraInterests ?? []).map((label) => (
                <span key={label} className="inline-flex h-9 items-center gap-1.5 rounded-control bg-accent-soft pl-3.5 pr-2 text-[13.5px] font-medium text-accent">
                  {label}
                  <button
                    type="button"
                    aria-label={`Remover ${label}`}
                    disabled={saveExtras.isPending}
                    onClick={() => saveExtras.mutate((me.extraInterests ?? []).filter((item) => item !== label))}
                    className="grid size-5 place-items-center rounded-full text-accent/70 transition-colors hover:bg-accent/15 hover:text-accent"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}
          <p className="mt-5 text-[13px] font-medium">Matérias com dificuldade</p>
          <p className="mt-0.5 text-[12px] text-faint">Só as matérias que existem no {SCHOOL_YEARS.find((y) => y.id === me.schoolYear)?.label ?? 'seu ano'} — cada uma vira um baralho-base com o conteúdo do ano.</p>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {subjectsForYear(me.schoolYear).map((name) => {
              const on = me.difficulties.includes(name)
              return (
                <button
                  key={name}
                  type="button"
                  aria-pressed={on}
                  disabled={pickDifficulties.isPending}
                  onClick={() => pickDifficulties.mutate(on ? me.difficulties.filter((i) => i !== name) : [...me.difficulties, name])}
                  className={cx('h-9 rounded-control px-3.5 text-[13.5px] font-medium transition-colors', on ? 'bg-danger-soft text-danger ring-1 ring-danger/40' : 'border border-line-strong bg-surface text-muted hover:text-fg')}
                >
                  {name}
                </button>
              )
            })}
          </div>
          <div className="mt-5 flex items-center justify-between gap-3 border-t border-line pt-4">
            <span className="min-w-0">
              <span className="block text-[13px] font-medium">Baralhos-base do ano</span>
              <span className="block text-[12px] text-faint">Cria (ou completa) um baralho por matéria de dificuldade, com o conteúdo do seu ano.</span>
            </span>
            <Button variant="primary" onClick={() => makeBase.mutate(undefined)} disabled={makeBase.isPending || !me.schoolYear || me.difficulties.length === 0}>
              {makeBase.isPending ? 'Criando…' : 'Criar'}
            </Button>
          </div>
        </div>
      </section>
      )}

      <section className="mt-8">
        <h2 className="text-[14px] font-semibold">Aparência</h2>
        <p className="mt-0.5 text-[12.5px] text-muted">Escolha entre modo claro e modo escuro. Vale para esta conta em qualquer dispositivo.</p>
        <div className="mt-3 flex gap-2">
          {([
            ['light', 'Claro', Sun],
            ['dark', 'Escuro', Moon],
          ] as const).map(([value, label, Icon]) => {
            const active = (me.appearance ?? 'light') === value
            return (
              <button
                key={value}
                type="button"
                aria-pressed={active}
                disabled={pickAppearance.isPending}
                onClick={() => pickAppearance.mutate(value)}
                className={cx('flex h-11 flex-1 items-center justify-center gap-2 rounded-control text-[14px] font-medium transition-colors', active ? 'bg-accent text-white' : 'border border-line-strong bg-surface text-muted hover:text-fg')}
              >
                <Icon className="size-4" />
                {label}
              </button>
            )
          })}
        </div>
      </section>

      <section className="mt-8">
        <h2 className="text-[14px] font-semibold">Acessibilidade</h2>
        <p className="mt-0.5 text-[12.5px] text-muted">Como o texto aparece — vale para esta conta em qualquer dispositivo.</p>
        <div className="mt-3 flex gap-2">
          {([
            ['normal', 'Normal'],
            ['large', 'Grande'],
            ['xlarge', 'Muito grande'],
          ] as const).map(([value, label]) => {
            const active = (me.textSize ?? 'normal') === value
            return (
              <button
                key={value}
                type="button"
                aria-pressed={active}
                disabled={saveAccess.isPending}
                onClick={() => saveAccess.mutate({ textSize: value })}
                className={cx(
                  'h-11 flex-1 rounded-control text-[14px] font-medium transition-colors',
                  active ? 'bg-accent text-white' : 'border border-line-strong bg-surface text-muted hover:text-fg',
                )}
              >
                {label}
              </button>
            )
          })}
        </div>
        <div className="mt-3 divide-y divide-line rounded-card bg-surface shadow-card">
          <div className="flex items-center gap-3 p-4">
            <span className="min-w-0 flex-1">
              <span className="block text-[13.5px] font-medium">Texto fácil de ler</span>
              <span className="block text-[12.5px] text-muted">Fonte OpenDyslexic com letras e palavras mais espaçadas — indicada para dislexia.</span>
            </span>
            <Button
              variant={me.easyRead ? 'primary' : 'secondary'}
              disabled={saveAccess.isPending}
              onClick={() => saveAccess.mutate({ easyRead: !me.easyRead })}
            >
              {me.easyRead ? 'Ligado' : 'Ligar'}
            </Button>
          </div>
          <div className="flex items-center gap-3 p-4">
            <span className="min-w-0 flex-1">
              <span className="block text-[13.5px] font-medium">Alto contraste</span>
              <span className="block text-[12.5px] text-muted">Cores mais marcadas e bordas nítidas — ajuda quem tem baixa visão.</span>
            </span>
            <Button
              variant={me.highContrast ? 'primary' : 'secondary'}
              disabled={saveAccess.isPending}
              onClick={() => saveAccess.mutate({ highContrast: !me.highContrast })}
            >
              {me.highContrast ? 'Ligado' : 'Ligar'}
            </Button>
          </div>
        </div>
      </section>

      <section className="mt-8">
        <h2 className="text-[14px] font-semibold">Tema</h2>
        <p className="mt-0.5 text-[12.5px] text-muted">Escolha a cor da interface. Vale para esta conta em qualquer dispositivo.</p>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {/* Conta de professor não ganha pontos estudando — os três temas que
              custam pontos ficam de fora (as paletas liberadas continuam). */}
          {(isTeacher ? THEMES.filter((theme) => !theme.price) : THEMES).map((theme) => {
            const active = me.themeId === theme.id
            const price = theme.price ?? 0
            const owned = price === 0 || Boolean(rewards?.items.find((item) => item.id === theme.id)?.owned)
            const missing = price - (rewards?.points ?? 0)
            const onPick = () => {
              if (owned) pickTheme.mutate(theme.id)
              else if (rewards && missing <= 0) buyTheme.mutate(theme.id)
              else toast(rewards ? `Faltam ${missing} pontos — ganhe estudando na aba Conquistas` : 'Carregando seus pontos…')
            }
            return (
              <button
                key={theme.id}
                type="button"
                onClick={onPick}
                disabled={pickTheme.isPending || buyTheme.isPending}
                aria-pressed={active}
                className={cx(
                  'flex items-center gap-2.5 rounded-card bg-surface p-3 text-left shadow-card transition-[box-shadow,border-color]',
                  active ? 'ring-2 ring-accent ring-offset-2 ring-offset-bg' : 'hover:bg-surface-2',
                )}
              >
                <span
                  className="grid size-8 shrink-0 place-items-center rounded-tile text-[13px] font-bold text-white"
                  style={{ background: theme.accent }}
                  aria-hidden
                >
                  A
                </span>
                <span className="min-w-0">
                  <span className="flex items-center gap-1.5">
                    <span className="truncate text-[13px] font-medium">{theme.name}</span>
                    {!owned && <Lock className="size-3.5 shrink-0 text-warning" />}
                  </span>
                  <span className="mt-1 flex gap-1" aria-hidden>
                    <span className="size-2.5 rounded-full" style={{ background: theme.accentSoft }} />
                    <span className="size-2.5 rounded-full" style={{ background: theme.accent }} />
                    <span className="size-2.5 rounded-full" style={{ background: theme.accentDeep }} />
                  </span>
                  {!owned && (
                    <span className="mt-1 block text-[11px] font-semibold text-warning">
                      {missing > 0 ? `Faltam ${missing} pts` : `${price} pts — toque para comprar`}
                    </span>
                  )}
                </span>
              </button>
            )
          })}
        </div>
      </section>

      <section className="mt-8">
        <h2 className="text-[14px] font-semibold">Aplicativo</h2>
        <p className="mt-0.5 text-[12.5px] text-muted">Use a BrainUp como aplicativo, com ícone na tela.</p>
        <div className="mt-3 divide-y divide-line rounded-card bg-surface shadow-card">
          <InstallRow />
        </div>
      </section>

      <section className="mt-8">
        <h2 className="text-[14px] font-semibold">Dados</h2>
        <div className="mt-3 divide-y divide-line rounded-card bg-surface shadow-card">
          {/* Privacidade no topo: é o item de leitura, o que vale abrir antes. */}
          <Link to="/privacidade" className="flex items-center gap-3 p-4 transition-colors hover:bg-surface-2">
            <span className="min-w-0 flex-1">
              <span className="block text-[13.5px] font-medium">Política de privacidade</span>
              <span className="block text-[12.5px] text-muted">O que o BrainUp guarda, com quem compartilha e como exercer seus direitos sobre os dados.</span>
            </span>
            <span className="inline-flex h-9 shrink-0 select-none items-center justify-center whitespace-nowrap rounded-control border border-line-strong bg-surface px-3.5 text-[13.5px] font-medium shadow-[0_1px_1px_rgb(20_20_24/0.04)]">
              Ler
            </span>
          </Link>
          {isStudent && (
            <div className="flex items-center gap-3 p-4">
              <span className="min-w-0 flex-1">
                <span className="block text-[13.5px] font-medium">Responsável (menores)</span>
                <span className="block text-[12.5px] text-muted">
                  {consent?.guardian
                    ? `Autorizado por ${consent.guardian.name} · ${consent.guardian.email} em ${new Date(consent.guardian.at).toLocaleDateString('pt-BR')}.`
                    : 'Menores de idade precisam da autorização de um responsável legal — registre o nome e o contato dele.'}
                </span>
              </span>
              {consent?.guardian ? (
                <Button variant="secondary" loading={removeGuardian.isPending} onClick={() => removeGuardian.mutate()}>
                  Remover
                </Button>
              ) : (
                <Button onClick={() => setGuardianOpen(true)}>Registrar</Button>
              )}
            </div>
          )}
          {isStudent && (
          <div className="flex items-center gap-3 p-4">
            <span className="min-w-0 flex-1">
              <span className="block text-[13.5px] font-medium">Restaurar baralhos de exemplo</span>
              <span className="block text-[12.5px] text-muted">Substitui sua biblioteca pelos três baralhos iniciais.</span>
            </span>
            <Button onClick={() => setConfirm('reset')}>Restaurar</Button>
          </div>
          )}
          <div className="flex items-center gap-3 p-4">
            <span className="min-w-0 flex-1">
              <span className="block text-[13.5px] font-medium">Baixar backup</span>
              <span className="block text-[12.5px] text-muted">Arquivo .json com baralhos, progresso, perfil e histórico — guarde onde quiser.</span>
            </span>
            <Button onClick={() => void downloadBackup()}>Baixar</Button>
          </div>
          <div className="flex items-center gap-3 p-4">
            <span className="min-w-0 flex-1">
              <span className="block text-[13.5px] font-medium">Importar backup</span>
              <span className="block text-[12.5px] text-muted">Substitui os dados desta conta pelos do arquivo. As fotos dos cartões não entram no backup.</span>
            </span>
            <input
              ref={backupInput}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(event) => {
                void pickBackup(event.target.files?.[0])
                event.target.value = ''
              }}
            />
            <Button variant="secondary" onClick={() => backupInput.current?.click()}>
              Importar
            </Button>
          </div>
          {/* As duas destrutivas ficam por baixo de tudo, a mais radical na última linha. */}
          {isStudent && (
          <div className="flex items-center gap-3 p-4">
            <span className="min-w-0 flex-1">
              <span className="block text-[13.5px] font-medium">Limpar biblioteca</span>
              <span className="block text-[12.5px] text-muted">Apaga todos os baralhos, cartões e sessões. Não dá para desfazer.</span>
            </span>
            <Button variant="danger" onClick={() => setConfirm('clear')}>
              Limpar
            </Button>
          </div>
          )}
          <div className="flex items-center gap-3 p-4">
            <span className="min-w-0 flex-1">
              <span className="block text-[13.5px] font-medium text-danger">Deletar conta</span>
              <span className="block text-[12.5px] text-muted">Apaga permanentemente baralhos, progresso, perfil, interesses, identificação, metas e histórico — e sai da conta. Não dá para desfazer.</span>
            </span>
            <Button variant="danger" onClick={() => setConfirm('account')}>
              Deletar conta
            </Button>
          </div>
        </div>
      </section>

      <Dialog
        open={guardianOpen}
        onClose={() => setGuardianOpen(false)}
        title="Autorização do responsável"
        description="Menores de idade precisam da autorização de um responsável legal. Guardamos só o nome, o contato e a data — e você pode remover quando quiser."
        footer={
          <>
            <Button variant="secondary" onClick={() => setGuardianOpen(false)}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              loading={saveGuardian.isPending}
              disabled={guardianName.trim().length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(guardianEmail.trim())}
              onClick={() =>
                saveGuardian.mutate({
                  guardianName: guardianName.trim(),
                  guardianEmail: guardianEmail.trim().toLowerCase(),
                  guardianLink,
                  confirm: true,
                })
              }
            >
              Salvar
            </Button>
          </>
        }
      >
        <p className="text-[13px] font-medium">Nome do responsável</p>
        <Input className="mt-1.5" placeholder="Nome completo" value={guardianName} maxLength={80} onChange={(e) => setGuardianName(e.target.value)} />
        <p className="mt-3.5 text-[13px] font-medium">E-mail do responsável</p>
        <Input
          className="mt-1.5"
          type="email"
          placeholder="responsavel@email.com"
          value={guardianEmail}
          maxLength={160}
          onChange={(e) => setGuardianEmail(e.target.value)}
        />
        <p className="mt-3.5 text-[13px] font-medium">Como o responsável fica sabendo das novidades</p>
        <div className="mt-1.5 flex flex-wrap gap-2">
          {([
            ['email', 'Recebe e-mails aqui'],
            ['other', 'Prefiro combinar por outro canal'],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={guardianLink === id}
              onClick={() => setGuardianLink(id)}
              className={cx(
                'h-9 rounded-control px-3.5 text-[13.5px] font-medium transition-colors',
                guardianLink === id ? 'bg-accent text-white' : 'border border-line-strong bg-surface text-muted hover:text-fg',
              )}
            >
              {label}
            </button>
          ))}
        </div>
        {saveGuardian.isError && <p className="mt-3 text-[12.5px] text-danger">{saveGuardian.error.message}</p>}
      </Dialog>

      <Dialog
        open={switcher}
        onClose={() => setSwitcher(false)}
        title="Trocar de conta"
        description={
          isNativeApp()
            ? 'Contas salvas neste app. Cada uma fica com a própria sessão: trocar não pede login de novo, e nenhuma senha é guardada.'
            : 'Contas usadas neste dispositivo. Para entrar em outra, você autentica de novo no Freebuff — nenhuma senha é guardada aqui.'
        }
        footer={<Button onClick={() => setSwitcher(false)}>Fechar</Button>}
      >
        <ul className="flex flex-col gap-2">
          <li className="flex items-center gap-3 rounded-tile bg-surface-2 px-3 py-2.5">
            <Avatar name={me.user.name ?? me.user.email ?? 'Você'} hue={205} src={me.user.picture} size={40} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13.5px] font-medium">{me.user.name ?? 'Sessão ativa'}</span>
              {me.user.email && <span className="block truncate text-[12px] text-muted">{me.user.email}</span>}
            </span>
            <Badge dot>Conectado</Badge>
          </li>
          {known
            .filter((account) => account.sub !== me.user.sub)
            .map((account) => (
              <li key={account.sub} className="flex items-center gap-3 rounded-tile border border-line px-3 py-2.5">
                <Avatar
                  name={account.name ?? account.email ?? 'Conta'}
                  hue={[...account.sub].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 360, 0)}
                  src={account.picture}
                  size={40}
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13.5px] font-medium">{account.name ?? 'Conta'}</span>
                  {account.email && <span className="block truncate text-[12px] text-muted">{account.email}</span>}
                </span>
                {/* No navegador o link de login de cada linha apontava para o
                    MESMO destino do botão de baixo — dois botões iguais, e o da
                    linha prometia entrar naquela conta quando na verdade abria o
                    login do Freebuff. Só no app é que a troca é por partição. */}
                {isNativeApp() && (
                  <button
                    type="button"
                    onClick={() => {
                      // A janela muda para a partição desta conta: a sessão
                      // dela continua salva, então entra direto.
                      setSwitcher(false)
                      void switchToAccount(account.sub)
                    }}
                    className="inline-flex h-8 shrink-0 items-center rounded-tile border border-line-strong bg-surface px-3 text-[12.5px] font-medium text-muted transition-colors hover:border-accent hover:text-accent"
                  >
                    Entrar
                  </button>
                )}
                <button
                  type="button"
                  aria-label={`Remover ${account.name ?? account.email ?? 'conta'} deste dispositivo`}
                  onClick={() => {
                    forgetAccount(account.sub)
                    setKnown(listAccounts())
                  }}
                  className="grid size-6 shrink-0 place-items-center rounded-full text-[15px] text-faint transition-colors hover:bg-surface-2 hover:text-fg"
                >
                  ×
                </button>
              </li>
            ))}
        </ul>
                {/* No navegador é o link de login; no app abre uma partição
                    limpa, para a conta nova não sobrescrever a atual. */}
                {isNativeApp() ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSwitcher(false)
                      void addAccount()
                    }}
                    className="mt-3 inline-flex h-10 w-full items-center justify-center gap-2 rounded-control bg-accent px-4 text-[13.5px] font-medium text-white transition-colors hover:opacity-90"
                  >
                    <Plus className="size-4" />
                    Adicionar nova conta
                  </button>
                ) : (
                  <a
                    href={signInUrl('/')}
                    className="mt-3 inline-flex h-10 w-full items-center justify-center gap-2 rounded-control bg-accent px-4 text-[13.5px] font-medium text-white transition-colors hover:opacity-90"
                  >
                    <Plus className="size-4" />
                    Entrar com outra conta
                  </a>
                )}
      </Dialog>
      <ConfirmDialog open={confirm === 'reset'} onClose={() => setConfirm(null)} onConfirm={() => reset.mutate(undefined)} loading={reset.isPending} title="Restaurar baralhos de exemplo?" description="Seus baralhos atuais e o progresso serão substituídos." confirmLabel="Restaurar" />
      <ConfirmDialog open={confirm === 'clear'} onClose={() => setConfirm(null)} onConfirm={() => clear.mutate(undefined)} loading={clear.isPending} title="Limpar sua biblioteca?" description="Todos os baralhos, cartões e sessões serão apagados." confirmLabel="Limpar tudo" />
      <ConfirmDialog
        open={confirm === 'import'}
        onClose={() => {
          setConfirm(null)
          setPendingBackup(null)
        }}
        onConfirm={() => pendingBackup && importBackup.mutate(pendingBackup)}
        loading={importBackup.isPending}
        title="Restaurar este backup?"
        description="Isto substitui TODOS os dados desta conta (baralhos, progresso, perfil e turmas) pelos do arquivo escolhido. Não dá para desfazer."
        confirmLabel="Restaurar"
      />
      <ConfirmDialog
        open={confirm === 'account'}
        onClose={() => setConfirm(null)}
        onConfirm={() => deleteAccount.mutate(undefined)}
        loading={deleteAccount.isPending}
        title="Tem certeza de que quer deletar a conta?"
        description="Isto apaga permanentemente TODOS os dados desta conta: baralhos, cartões, progresso, interesses, perfil, identificação, metas e histórico da IA. Não dá para desfazer."
        confirmLabel="Deletar conta"
      />
    </div>
  )
}
