import { Copy, HeartHandshake, Link2, Printer, X } from 'lucide-react'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'

import { useWeeklySummary } from '../components/FamilySummary'
import { Button, Card, Dialog, Skeleton, Spinner, useToast } from '../components/ui'
import { api, useApiMutation, useAssignments, useMe } from '../lib/api'
import { cx } from '../lib/cx'
import { relativeTime } from '../lib/format'
import type { Assignment, FamilyStudent, FamilyWeek, FamilyWeekTrend, HouseholdWeek } from '../../shared/types'

const STATUS_LABEL = { pendente: 'Pendente', atrasada: 'Atrasada', concluida: 'Feita' } as const

type Report = {
  student: FamilyStudent
  summary: string
  stats: FamilyWeek
  tasks: Assignment[]
  /** Última atividade do aluno (null = nunca registrou nada). */
  lastSeenAt: number | null
}

/** Mesma régua do painel do professor: 3 dias sem nada registrado. */
const INACTIVE_MS = 3 * 86_400_000

function statusCounts(tasks: Assignment[]) {
  return {
    done: tasks.filter((t) => t.status === 'concluida').length,
    pending: tasks.filter((t) => t.status === 'pendente').length,
    late: tasks.filter((t) => t.status === 'atrasada').length,
  }
}

/** Cinco números da semana, iguais no boletim do aluno e no do responsável. */
function WeekTiles({ stats }: { stats: FamilyWeek | null }) {
  const tiles = [
    { label: 'Dias de estudo', value: String(stats?.days ?? 0), hint: 'nos últimos 7 dias' },
    { label: 'Minutos', value: String(stats?.minutes ?? 0), hint: 'dedicados nesta semana' },
    {
      label: 'Acertos nos desafios',
      value: `${stats?.correct ?? 0}/${stats?.total ?? 0}`,
      hint: `${stats?.challenges ?? 0} desafio(s) concluído(s)`,
    },
    { label: 'Listas de leitura', value: String(stats?.books ?? 0), hint: 'geradas na semana' },
    { label: 'Cartões dominados', value: String(stats?.mastered ?? 0), hint: 'no total' },
  ]
  return (
    <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      {tiles.map((tile) => (
        <li key={tile.label} className="rounded-card bg-surface p-4 shadow-card">
          <p className="text-[24px] font-bold tabular-nums leading-none">{tile.value}</p>
          <p className="mt-2 text-[13px] font-medium">{tile.label}</p>
          <p className="mt-0.5 text-[12px] text-faint">{tile.hint}</p>
        </li>
      ))}
    </ul>
  )
}

/** Folha do boletim: o mesmo resumo em papel — imprime ou guarda como PDF.
 *  Só ela vai para a impressão (`.print-sheet` no CSS global). */
function BulletinSheet({
  open,
  onClose,
  summary,
  stats,
  tasks,
  name,
}: {
  open: boolean
  onClose: () => void
  summary: string | null
  stats: FamilyWeek | null
  tasks: Assignment[]
  name: string
}) {
  const counts = statusCounts(tasks)
  const fmt = (d: Date) => d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
  // Mesma janela do boletim: de `agora - 7 dias` até hoje (igual à régua do
  // servidor), senão a folha imprimiria um período que não é o dos números.
  const period = `${fmt(new Date(Date.now() - 7 * 86_400_000))} a ${fmt(new Date())}`
  const rows = [
    { label: 'Dias de estudo', value: String(stats?.days ?? 0) },
    { label: 'Minutos', value: String(stats?.minutes ?? 0) },
    { label: 'Acertos', value: `${stats?.correct ?? 0}/${stats?.total ?? 0}` },
    { label: 'Listas de leitura', value: String(stats?.books ?? 0) },
    { label: 'Cartões dominados', value: String(stats?.mastered ?? 0) },
  ]
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Folha do boletim"
      description="Pronta para imprimir ou guardar como PDF."
      width={560}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Fechar
          </Button>
          <Button variant="primary" onClick={() => window.print()}>
            <Printer className="size-4" />
            Imprimir
          </Button>
        </>
      }
    >
      <div className="print-sheet rounded-tile border border-line bg-white p-6 text-[13px] leading-relaxed">
        <div className="flex items-start justify-between gap-3 border-b border-[#dcdcdc] pb-3">
          <div>
            <p className="text-[17px] font-bold tracking-tight text-[#111]">BrainUp — boletim da semana</p>
            <p className="mt-0.5 text-[12px] text-[#555]">
              {name ? `${name} · ` : ''}
              {period}
            </p>
          </div>
          <img src="/logo.png" alt="BrainUp" className="h-10 w-10 shrink-0" />
        </div>

        {summary && <p className="mt-3 text-[13px] leading-relaxed text-[#222]">{summary}</p>}

        <ul className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-5">
          {rows.map((row) => (
            <li key={row.label} className="rounded-tile border border-[#e2e2e2] px-3 py-2 text-center">
              <p className="text-[20px] font-bold tabular-nums leading-none text-[#111]">{row.value}</p>
              <p className="mt-1 text-[11px] text-[#555]">{row.label}</p>
            </li>
          ))}
        </ul>

        <p className="mt-4 text-[12.5px] font-semibold text-[#111]">Tarefas da turma</p>
        <p className="text-[12.5px] text-[#555]">
          {counts.done} feita(s) · {counts.pending} pendente(s) · {counts.late} atrasada(s)
        </p>
        {tasks.length > 0 && (
          <ul className="mt-1.5 list-disc pl-5 text-[12.5px] text-[#333]">
            {tasks.slice(0, 8).map((task) => (
              <li key={task.id}>
                {task.title} — {STATUS_LABEL[task.status]}
                {task.dueDay ? ` (prazo ${new Date(`${task.dueDay}T12:00:00`).toLocaleDateString('pt-BR')})` : ''}
              </li>
            ))}
          </ul>
        )}

        <p className="mt-4 border-t border-[#dcdcdc] pt-2 text-[11px] text-[#777]">
          Gerado em {new Date().toLocaleDateString('pt-BR')} · BrainUp
        </p>
      </div>
    </Dialog>
  )
}

/** Evolução do responsável: as últimas janelas de 7 dias em barras (dias de
 *  estudo) e numa tabela — a mesma régua do boletim, semana por semana. */
function WeekTrend({ items }: { items: FamilyWeekTrend[] }) {
  const oldestFirst = [...items].reverse()
  const max = Math.max(1, ...items.map((week) => week.days))
  return (
    <Card className="mt-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[14px] font-semibold">Evolução 📈</h2>
        <span className="text-[12px] text-faint">últimas {items.length} janelas de 7 dias</span>
      </div>
      <p className="mt-1 text-[12.5px] text-faint">
        Barra mais alta = mais dias de estudo naquele período. A primeira linha é a semana que o boletim mostra.
      </p>
      <ul className="mt-4 flex h-28 items-end gap-1.5">
        {oldestFirst.map((week) => (
          <li
            key={week.week}
            className="flex h-full flex-1 flex-col items-center justify-end gap-1"
            title={`${week.label}: ${week.days} dia(s), ${week.minutes} min, ${week.correct}/${week.total} acertos`}
          >
            <span className="text-[11px] font-semibold tabular-nums text-muted">{week.days}</span>
            <span
              className={cx(
                'w-full rounded-t-[4px]',
                week.days === 0 ? 'h-[3px] bg-surface-2' : week.current ? 'bg-accent' : 'bg-accent opacity-55',
              )}
              style={{ height: week.days === 0 ? undefined : `${Math.max(6, Math.round((week.days / max) * 72))}px` }}
            />
          </li>
        ))}
      </ul>
      <div className="mt-1.5 flex gap-1.5">
        {oldestFirst.map((week) => (
          <p
            key={week.week}
            className={cx('flex-1 text-center text-[10px] tabular-nums', week.current ? 'font-semibold text-muted' : 'text-faint')}
          >
            {week.label.slice(0, 5)}
          </p>
        ))}
      </div>

      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-[12.5px]">
          <thead>
            <tr className="border-b border-line text-left text-[11px] uppercase tracking-wide text-faint">
              <th className="py-1.5 font-medium">Período</th>
              <th className="py-1.5 text-right font-medium">Dias</th>
              <th className="py-1.5 text-right font-medium">Min</th>
              <th className="py-1.5 text-right font-medium">Desafios</th>
              <th className="py-1.5 text-right font-medium">Acertos</th>
              <th className="py-1.5 text-right font-medium">Listas</th>
            </tr>
          </thead>
          <tbody>
            {items.map((week) => (
              <tr key={week.week} className={cx('border-b border-line/60', week.current && 'font-semibold')}>
                <td className="py-1.5">
                  {week.label}
                  {week.current && <span className="ml-1 text-[11px] font-medium text-accent">· atual</span>}
                </td>
                <td className="py-1.5 text-right tabular-nums">{week.days}</td>
                <td className="py-1.5 text-right tabular-nums">{week.minutes}</td>
                <td className="py-1.5 text-right tabular-nums">{week.challenges}</td>
                <td className="py-1.5 text-right tabular-nums">
                  {week.correct}/{week.total}
                </td>
                <td className="py-1.5 text-right tabular-nums">{week.books}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  )
}

/** Tarefas da turma com selo de status (pendente / atrasada / feita). */
function TaskList({ tasks }: { tasks: Assignment[] }) {
  const counts = statusCounts(tasks)
  return (
    <Card className="mt-4 p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-[14px] font-semibold">Tarefas da turma 📋</h2>
        <div className="flex flex-wrap gap-1.5 text-[11.5px] font-semibold">
          <span className="rounded-full bg-danger-soft px-2 py-0.5 text-danger">{counts.late} atrasada(s)</span>
          <span className="rounded-full bg-surface-2 px-2 py-0.5 text-muted">{counts.pending} pendente(s)</span>
          <span className="rounded-full bg-success-soft px-2 py-0.5 text-success">{counts.done} feita(s)</span>
        </div>
      </div>
      {tasks.length === 0 ? (
        <p className="mt-3 text-[13.5px] text-muted">Nenhuma tarefa lançada para a turma neste momento.</p>
      ) : (
        <ul className="mt-3 flex flex-col gap-2">
          {tasks.map((task) => (
            <li key={task.id} className="flex items-start justify-between gap-3 rounded-tile bg-surface-2 px-3.5 py-3">
              <div className="min-w-0">
                <p className="text-[13.5px] font-medium">{task.title}</p>
                <p className="mt-0.5 text-[12px] text-faint">
                  {task.className}
                  {task.dueDay ? ` · prazo ${new Date(`${task.dueDay}T12:00:00`).toLocaleDateString('pt-BR')}` : ''}
                </p>
              </div>
              <span
                className={cx(
                  'shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold',
                  task.status === 'atrasada' && 'bg-danger-soft text-danger',
                  task.status === 'concluida' && 'bg-success-soft text-success',
                  task.status === 'pendente' && 'bg-surface text-muted',
                )}
              >
                {STATUS_LABEL[task.status]}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

/** A mesma rota, dois donos: o aluno vê o próprio boletim e o código para
 *  entregar; o responsável (papel "family") vê os alunos que conectou. */
export function Familia() {
  const { data: me } = useMe()
  return me?.role === 'family' ? <GuardianArea /> : <StudentFamilyPage />
}

/* ----------------------------- Lado do aluno ----------------------------- */

function StudentFamilyPage() {
  const toast = useToast()
  const { summary, stats, isLoading, generate } = useWeeklySummary()
  const { data: assignments } = useAssignments()
  const { data: me } = useMe()
  const [sheet, setSheet] = useState(false)
  const code = useQuery({
    queryKey: ['family-code'],
    queryFn: () => api<{ code: string }>('/me/family-code'),
    staleTime: Infinity,
    retry: false,
  })

  async function copyCode() {
    if (!code.data) return
    try {
      await navigator.clipboard.writeText(code.data.code)
      toast('Código copiado! Mande para o responsável.')
    } catch {
      toast('Não deu para copiar neste navegador.')
    }
  }

  /** Texto simples para colar na conversa do responsável (WhatsApp/e-mail). */
  async function copyReport() {
    const tasks = assignments?.items ?? []
    const counts = statusCounts(tasks)
    const lines = [
      'BrainUp — boletim da semana',
      summary ? `Resumo: ${summary}` : '',
      stats
        ? `Números: ${stats.days} dia(s) de estudo, ${stats.minutes} minutos, ${stats.correct} de ${stats.total} acertos em ${stats.challenges} desafio(s), ${stats.books} lista(s) de leitura, ${stats.mastered} cartão(ões) dominado(s).`
        : '',
      tasks.length ? `Tarefas: ${counts.done} feita(s), ${counts.pending} pendente(s), ${counts.late} atrasada(s).` : '',
    ].filter(Boolean)
    try {
      await navigator.clipboard.writeText(lines.join('\n'))
      toast('Copiado! Cole na conversa do responsável.')
    } catch {
      toast('Não deu para copiar neste navegador.')
    }
  }

  if (isLoading) {
    return (
      <div className="grid gap-3">
        <Skeleton className="h-9 w-64" />
        <Skeleton className="h-[140px] rounded-card" />
        <Skeleton className="h-[120px] rounded-card" />
      </div>
    )
  }

  return (
    <div>
      <h1 className="text-[26px] font-bold tracking-[-0.02em]">Família 👨‍👩‍👧</h1>
      <p className="mt-1 text-[14.5px] text-muted">
        O boletim da semana para o responsável acompanhar — resumo, números e tarefas num lugar só.
      </p>

      <Card className="mt-5 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[14px] font-semibold">Resumo da semana</h2>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={copyReport} disabled={!summary && !stats}>
              <Copy className="size-4" />
              Copiar
            </Button>
            <Button variant="secondary" onClick={() => setSheet(true)} disabled={!stats}>
              <Printer className="size-4" />
              Folha
            </Button>
            <Button variant="secondary" disabled={generate.isPending} onClick={() => generate.mutate(undefined)}>
              {generate.isPending ? <Spinner className="size-4" /> : null}
              {summary ? 'Gerar de novo' : 'Gerar com IA'}
            </Button>
          </div>
        </div>
        {summary ? (
          <p className="mt-3 text-[13.5px] leading-relaxed text-muted">{summary}</p>
        ) : (
          <p className="mt-3 text-[13px] leading-relaxed text-muted">
            Um parágrafo simples do que você estudou nesta semana — dias, minutos, acertos e sequência.
          </p>
        )}
        {generate.error && <p className="mt-2 text-[13px] text-danger">{generate.error.message}</p>}
        <p className="mt-3 border-t border-line pt-3 text-[12px] text-faint">
          Este resumo também vai para o seu e-mail automaticamente, uma vez por semana.
        </p>
      </Card>

      <WeekTiles stats={stats} />
      <TaskList tasks={assignments?.items ?? []} />

      <BulletinSheet open={sheet} onClose={() => setSheet(false)} summary={summary} stats={stats} tasks={assignments?.items ?? []} name={me?.user.name ?? ''} />

      <Card className="mt-4 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-[14px] font-semibold">Conectar um responsável</h2>
            <p className="mt-1 text-[13px] text-muted">
              Mande este código para quem cuida de você: ele cria a conta de responsável, cola o código aqui e passa a
              ver a sua semana.
            </p>
          </div>
          <Button variant="secondary" onClick={copyCode} disabled={!code.data}>
            <Copy className="size-4" />
            Copiar código
          </Button>
        </div>
        <p className="mt-3 rounded-tile bg-surface-2 py-4 text-center text-[30px] font-bold tracking-[0.35em] tabular-nums">
          {code.data ? code.data.code : '······'}
        </p>
        {code.error && <p className="mt-2 text-[13px] text-danger">{code.error.message}</p>}
      </Card>

      <p className="mt-4 flex items-center gap-2 text-[12.5px] text-faint">
        <HeartHandshake className="size-4" />
        Os números vêm da atividade real dos últimos 7 dias — nada aqui é nota ou cobrança.
      </p>
    </div>
  )
}

/* ---------------------------- Lado do responsável ---------------------------- */

function GuardianArea() {
  const toast = useToast()
  const [draft, setDraft] = useState('')
  const [selected, setSelected] = useState<string | null>(null)
  const [sheet, setSheet] = useState(false)

  const students = useQuery({
    queryKey: ['family-students'],
    queryFn: () => api<{ items: FamilyStudent[] }>('/family/students'),
    staleTime: 15_000,
  })
  const items = students.data?.items ?? []
  const active = selected ?? items[0]?.sub ?? null

  const report = useQuery({
    queryKey: ['family-report', active],
    queryFn: () => api<Report>(`/family/report?student=${encodeURIComponent(active ?? '')}`),
    enabled: Boolean(active),
    staleTime: 30_000,
  })

  // Evolução: as 8 janelas de 7 dias do aluno selecionado (mesma régua do boletim).
  const history = useQuery({
    queryKey: ['family-history', active],
    queryFn: () => api<{ items: FamilyWeekTrend[] }>(`/family/history?student=${encodeURIComponent(active ?? '')}`),
    enabled: Boolean(active),
    staleTime: 60_000,
  })

  // Semana da casa: só com dois ou mais alunos conectados faz sentido somar.
  const household = useQuery({
    queryKey: ['family-household'],
    queryFn: () => api<HouseholdWeek>('/family/household'),
    enabled: items.length >= 2,
    staleTime: 30_000,
  })
  const home = household.data
  const homeStats = home?.stats ?? null

  const link = useApiMutation(
    (code: string) => api<{ ok: boolean; student: FamilyStudent }>('/family/link', { method: 'POST', json: { code } }),
    ['family-students'],
    {
      onSuccess: (result) => {
        setDraft('')
        setSelected(result.student.sub)
        toast(`${result.student.name} conectado!`)
      },
    },
  )

  const unlink = useApiMutation(
    (sub: string) => api<{ ok: boolean }>('/family/unlink', { method: 'POST', json: { sub } }),
    ['family-students', 'family-report'],
    { onSuccess: () => toast('Aluno desconectado.') },
  )

  const connect = (
    <Card className="mt-5 p-5">
      <h2 className="text-[14px] font-semibold">Conectar um aluno</h2>
      <p className="mt-1 text-[13px] text-muted">
        Peça a quem estuda o código de 6 caracteres que aparece na aba Família da conta dele — é o mesmo jeito do código
        da turma do professor.
      </p>
      <div className="mt-3 flex flex-wrap items-end gap-2.5">
        <label className="min-w-[190px] flex-1">
          <span className="mb-1 block text-[12px] font-medium text-muted">Código do aluno</span>
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value.toUpperCase())}
            maxLength={8}
            placeholder="Ex.: K7MP2X"
            className="h-11 w-full rounded-tile border border-line-strong bg-surface px-3 text-[15px] font-semibold tracking-[0.2em] uppercase outline-none focus:border-accent"
          />
        </label>
        <Button variant="primary" disabled={draft.trim().length < 4 || link.isPending} onClick={() => link.mutate(draft.trim())}>
          {link.isPending ? <Spinner className="size-4" /> : <Link2 className="size-4" />}
          Conectar
        </Button>
      </div>
      {link.error && <p className="mt-2 text-[13px] text-danger">{link.error.message}</p>}
    </Card>
  )

  if (students.isLoading) {
    return (
      <div className="grid gap-3">
        <Skeleton className="h-9 w-64" />
        <Skeleton className="h-[140px] rounded-card" />
        <Skeleton className="h-[120px] rounded-card" />
      </div>
    )
  }

  if (items.length === 0) {
    return (
      <div>
        <h1 className="text-[26px] font-bold tracking-[-0.02em]">Acompanhamento 👨‍👩‍👧</h1>
        <p className="mt-1 text-[14.5px] text-muted">Conecte o aluno pelo código dele para ver a semana por aqui.</p>
        {connect}
      </div>
    )
  }

  return (
    <div>
      <h1 className="text-[26px] font-bold tracking-[-0.02em]">Acompanhamento 👨‍👩‍👧</h1>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {items.map((student) => {
          const on = student.sub === active
          return (
            <span
              key={student.sub}
              className={cx(
                'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-semibold transition-colors',
                on ? 'bg-accent text-white' : 'bg-surface text-muted',
              )}
            >
              <button type="button" className="outline-none" onClick={() => setSelected(student.sub)}>
                {student.name}
              </button>
              <button
                type="button"
                aria-label={`Desconectar ${student.name}`}
                className="opacity-70 hover:opacity-100"
                onClick={() => unlink.mutate(student.sub)}
              >
                <X className="size-3.5" />
              </button>
            </span>
          )
        })}
      </div>

      {items.length >= 2 && home && homeStats && (
        <Card className="mt-5 p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-[14px] font-semibold">Semana da casa 🏠</h2>
            <span className="text-[12px] text-faint">{home.students} alunos conectados</span>
          </div>
          <p className="mt-1 text-[12.5px] text-faint">
            A soma de todo mundo — os dias são contados em conjunto, então o mesmo dia de dois filhos vale um só.
          </p>
          <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { label: 'Dias de estudo', value: String(homeStats.days) },
              { label: 'Minutos juntos', value: String(homeStats.minutes) },
              { label: 'Acertos nos desafios', value: `${homeStats.correct}/${homeStats.total}` },
              { label: 'Listas de leitura', value: String(homeStats.books) },
            ].map((tile) => (
              <li key={tile.label} className="rounded-tile bg-surface-2 p-3">
                <p className="text-[20px] font-bold tabular-nums leading-none">{tile.value}</p>
                <p className="mt-1.5 text-[12px] text-muted">{tile.label}</p>
              </li>
            ))}
          </ul>
          <ul className="mt-3 flex flex-col gap-1.5 border-t border-line pt-3">
            {home.kids.map((kid) => (
              <li key={kid.sub} className="flex items-center justify-between gap-3 text-[13px]">
                <span className="min-w-0 truncate font-medium">{kid.name}</span>
                <span className="shrink-0 tabular-nums text-muted">
                  {kid.stats.days} dia(s) · {kid.stats.minutes} min · {kid.stats.correct}/{kid.stats.total} acertos
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {report.isLoading ? (
        <Skeleton className="mt-5 h-[140px] rounded-card" />
      ) : report.error ? (
        <p className="mt-5 rounded-card bg-surface p-5 text-[13.5px] text-danger">{report.error.message}</p>
      ) : (
        <>
          {report.data &&
            (report.data.lastSeenAt === null || Date.now() - report.data.lastSeenAt > INACTIVE_MS) && (
              <div className="mt-5 rounded-tile bg-danger-soft p-3">
                <p className="text-[12.5px] font-semibold text-danger">
                  {report.data.lastSeenAt === null
                    ? 'Ainda não há atividade registrada'
                    : '⚠️ Sem atividade há mais de 3 dias'}
                </p>
                <p className="mt-1 text-[13px] text-muted">
                  {report.data.lastSeenAt === null
                    ? `${report.data.student.name} ainda não estudou, não respondeu o desafio nem jogou por aqui.`
                    : `Última atividade ${relativeTime(report.data.lastSeenAt)} — vale um toque para retomar a sequência.`}
                </p>
              </div>
            )}
          <Card className="mt-5 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-[14px] font-semibold">Resumo da semana de {report.data?.student.name}</h2>
              <Button variant="secondary" onClick={() => setSheet(true)} disabled={!report.data}>
                <Printer className="size-4" />
                Folha
              </Button>
            </div>
            <p className="mt-3 text-[13.5px] leading-relaxed text-muted">{report.data?.summary}</p>
          </Card>
          <WeekTiles stats={report.data?.stats ?? null} />
          {history.isLoading && <Skeleton className="mt-4 h-[240px] rounded-card" />}
          {history.data && history.data.items.length > 0 && <WeekTrend items={history.data.items} />}
          <TaskList tasks={report.data?.tasks ?? []} />
          <BulletinSheet
            open={sheet}
            onClose={() => setSheet(false)}
            summary={report.data?.summary ?? null}
            stats={report.data?.stats ?? null}
            tasks={report.data?.tasks ?? []}
            name={report.data?.student.name ?? ''}
          />
        </>
      )}

      <p className="mt-4 flex items-center gap-2 text-[12.5px] text-faint">
        <HeartHandshake className="size-4" />
        Aqui é só leitura: os números vêm do que o aluno fez nos últimos 7 dias.
      </p>

      <div className="mt-4">{connect}</div>
    </div>
  )
}
