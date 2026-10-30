import { Check, ClipboardCopy, Flame, Mail, Plus, QrCode as QrIcon, Trash2, Users } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import qrcode from 'qrcode-generator'

import { SCHOOL_YEARS, type ClassDeck, type ClassStudentSummary, type MonthlyReport, type SchoolReport, type SchoolYear, type TeacherClass } from '../../shared/types'
import { SCHOOL_OPTIONS } from '../../shared/schools'
import { Button, ConfirmDialog, Dialog, Field, Select, Spinner, Textarea, useToast } from '../components/ui'
import { Logo } from '../components/Shell'
import { cx } from '../lib/cx'
import { api, useApiMutation, useDecks, useMe, useTeacherAssignments, useTeacherClasses, useTeacherStudent, useTeacherStudents } from '../lib/api'

/** "há 2 dias", "ontem", "há 35 min" — o último acesso de um aluno. */
function relTime(ts: number | null): string {
  if (!ts) return 'Sem atividade'
  const diff = Date.now() - ts
  const min = 60_000
  const hour = 3_600_000
  const day = 86_400_000
  if (diff < hour) return `há ${Math.max(1, Math.round(diff / min))} min`
  if (diff < day) return `há ${Math.round(diff / hour)} h`
  const days = Math.round(diff / day)
  return days === 1 ? 'ontem' : `há ${days} dias`
}

/* ---------------------------------- Painel ---------------------------------- */

/** O professor vê o progresso da turma — nunca o perfil completo do aluno. */
/** Tela de espera: a conta de professor foi criada, mas o painel só abre
 *  depois que o pedido de autorização enviado por e-mail é aprovado. */
export function TeacherPending() {
  const { data: me } = useMe()
  const freebuff = me?.capabilities.auth === 'freebuff'
  const steps = [
    { label: 'Pedido enviado', detail: 'Com registro funcional e escola informados.' },
    { label: 'Autorização por e-mail', detail: 'O administrador recebe o link de aprovação.' },
    { label: 'Painel liberado', detail: 'Aqui entram as turmas e o acompanhamento.' },
  ]

  return (
    <div className="flex min-h-screen flex-col bg-bg">
      <header className="flex h-16 items-center px-5 sm:px-8">
        <Logo />
      </header>
      <main className="mx-auto flex w-full max-w-[560px] flex-1 flex-col justify-center px-5 pb-16 sm:px-8">
        <span className="grid size-12 place-items-center rounded-2xl bg-accent-soft text-accent">
          <Mail className="size-6" />
        </span>
        <h1 className="mt-4 text-[26px] font-bold tracking-[-0.02em]">Aguardando autorização</h1>
        <p className="mt-2 text-[14.5px] leading-relaxed text-muted">
          Seu pedido de <strong className="font-medium text-fg">conta de professor</strong> foi registrado
          {me?.registry ? <> (registro <span className="whitespace-nowrap">{me.registry}</span>)</> : null}. Enviamos um e-mail com o link de
          autorização para o administrador da BrainUp — o painel da turma abre assim que ele aprovar.
        </p>
        <p className="mt-2 text-[13px] text-faint">Confira também a caixa de spam: a autorização costuma chegar em minutos.</p>

        <ol className="mt-5 flex flex-col gap-2">
          {steps.map((step, i) => (
            <li key={step.label} className="flex items-start gap-3 rounded-card bg-surface p-4 shadow-card">
              <span className="grid size-6 shrink-0 place-items-center rounded-full bg-accent text-[12px] font-bold text-white">{i + 1}</span>
              <span className="min-w-0">
                <span className="block text-[13.5px] font-medium">{step.label}</span>
                <span className="block text-[12.5px] text-muted">{step.detail}</span>
              </span>
            </li>
          ))}
        </ol>

        <div className="mt-6 flex flex-wrap items-center gap-2.5">
          <Button variant="primary" onClick={() => window.location.reload()}>
            Já foi autorizado — atualizar
          </Button>
          {freebuff && (
            <form method="post" action="/auth/freebuff/signout">
              <input type="hidden" name="returnTo" value="/" />
              <Button type="submit" variant="secondary">
                Sair
              </Button>
            </form>
          )}
        </div>
      </main>
    </div>
  )
}

export function TeacherHome() {
  const { data: students, isLoading } = useTeacherStudents()
  const { data: classes } = useTeacherClasses()
  const [openSub, setOpenSub] = useState<string | null>(null)
  const items = students?.items ?? []
  const hasClasses = (classes?.items.length ?? 0) > 0

  return (
    <div>
      <h1 className="text-[26px] font-bold tracking-[-0.02em]">Painel do professor</h1>
      <p className="mt-1 text-[14.5px] text-muted">O progresso dos seus alunos — sem acesso ao perfil completo deles.</p>

      <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          { label: 'Alunos na turma', value: items.length, unit: '' },
          { label: 'Ativos hoje', value: items.filter((s) => s.lastSeenAt && Date.now() - s.lastSeenAt < 86_400_000).length, unit: '' },
          { label: 'Sequência média', value: items.length ? Math.round(items.reduce((sum, s) => sum + s.streak, 0) / items.length) : 0, unit: 'dias' },
          { label: 'Sessões somadas', value: items.reduce((sum, s) => sum + s.sessions, 0), unit: '' },
          { label: 'Tarefas atrasadas', value: items.reduce((sum, s) => sum + s.assignments.late, 0), unit: '' },
          {
            label: 'Tarefas feitas',
            value: `${items.reduce((sum, s) => sum + s.assignments.done, 0)}/${items.reduce((sum, s) => sum + s.assignments.total, 0)}`,
            unit: '',
          },
        ].map((tile) => (
          <div key={tile.label} className="rounded-tile bg-surface-2 p-3">
            <p className="truncate text-[11.5px] text-faint">{tile.label}</p>
            <p className="mt-1 text-[20px] font-bold tabular-nums">
              {tile.value} {tile.unit && <span className="text-[11.5px] font-medium text-faint">{tile.unit}</span>}
            </p>
          </div>
        ))}
      </div>

      {isLoading && (
        <div className="mt-6 flex items-center gap-2 text-[13.5px] text-muted">
          <Spinner className="size-4" />
          Carregando a turma…
        </div>
      )}

      {!isLoading && items.length > 0 && <ClassComparison items={items} classes={classes?.items ?? []} />}

      {!isLoading && !hasClasses && (
        <div className="mt-6 rounded-card bg-surface p-5 shadow-card">
          <p className="text-[14px] font-semibold">Crie sua turma primeiro</p>
          <p className="mt-1 text-[13px] text-muted">
            Na aba <strong>Turmas</strong> você cria a turma e recebe um código de 6 caracteres. Os alunos digitam esse código em Configurações → Sua turma — ou aparecem sozinhos se tiverem a mesma escola e turma na identificação.
          </p>
        </div>
      )}

      {!isLoading && hasClasses && items.length === 0 && (
        <div className="mt-6 rounded-card bg-surface p-5 shadow-card">
          <p className="text-[14px] font-semibold">Nenhum aluno vinculado ainda</p>
          <p className="mt-1 text-[13px] text-muted">Compartilhe o código da turma: ele fica na aba Turmas. Assim que o aluno entrar, o progresso dele aparece aqui.</p>
        </div>
      )}

      {items.length > 0 && (
        <div className="mt-5 grid gap-2.5 sm:grid-cols-2">
          {items.map((student) => (
            <button
              key={student.sub}
              type="button"
              onClick={() => setOpenSub(student.sub)}
              className="flex items-center gap-3 rounded-card bg-surface p-4 text-left shadow-card transition-colors hover:bg-surface-2"
            >
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-accent-soft text-[15px] font-bold text-accent">
                {student.name.slice(0, 1).toUpperCase()}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14.5px] font-medium">{student.name}</span>
                <span className="mt-0.5 flex items-center gap-2.5 text-[12px] text-muted">
                  {student.className && <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[11.5px] font-medium">{student.className}</span>}
                  <span>{relTime(student.lastSeenAt)}</span>
                </span>
                <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] text-faint tabular-nums">
                  <span>
                    {student.days} {student.days === 1 ? 'dia' : 'dias'}
                  </span>
                  <span>
                    · {student.booksDays} {student.booksDays === 1 ? 'lista' : 'listas'}
                  </span>
                  {student.mock && <span>· simulado {student.mock.best}%</span>}
                  <span>
                    · tarefas {student.assignments.done}/{student.assignments.total}
                  </span>
                  {student.assignments.late > 0 && (
                    <span className="font-semibold text-danger">
                      · {student.assignments.late} atrasada{student.assignments.late > 1 ? 's' : ''}
                    </span>
                  )}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-3 text-[13px] font-semibold tabular-nums">
                {student.streak > 0 && (
                  <span className="inline-flex items-center gap-1 text-warning">
                    <Flame className="size-3.5" />
                    {student.streak}
                  </span>
                )}
                <span className="text-muted">{student.sessions} sess.</span>
              </span>
            </button>
          ))}
        </div>
      )}

      <TeacherExtras items={items} />

      <StudentDetailDialog sub={openSub} onClose={() => setOpenSub(null)} />
    </div>
  )
}

/** Turmas lado a lado: os mesmos números do topo, separados por turma — só
 *  aparece quando há mais de uma para comparar. */
function ClassComparison({ items, classes }: { items: ClassStudentSummary[]; classes: TeacherClass[] }) {
  const groups = new Map<string, ClassStudentSummary[]>()
  for (const student of items) {
    const key = student.className.trim() || 'Sem turma informada'
    groups.set(key, [...(groups.get(key) ?? []), student])
  }
  // Turma criada ainda sem aluno aparece com zeros, para não sumir da comparação.
  for (const klass of classes) if (!groups.has(klass.className)) groups.set(klass.className, [])

  const rows = [...groups.entries()].map(([name, list]) => ({
    name,
    alunos: list.length,
    ativos: list.filter((s) => s.lastSeenAt && Date.now() - s.lastSeenAt < 86_400_000).length,
    streak: list.length ? Math.round(list.reduce((sum, s) => sum + s.streak, 0) / list.length) : 0,
    sessions: list.reduce((sum, s) => sum + s.sessions, 0),
    late: list.reduce((sum, s) => sum + s.assignments.late, 0),
    done: list.reduce((sum, s) => sum + s.assignments.done, 0),
    total: list.reduce((sum, s) => sum + s.assignments.total, 0),
  }))
  if (rows.length < 2) return null

  return (
    <div className="mt-6 rounded-card bg-surface p-4 shadow-card">
      <div className="flex items-center justify-between">
        <h2 className="text-[14px] font-semibold">Turmas lado a lado</h2>
        <span className="text-[12px] text-faint">{rows.length} turmas</span>
      </div>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[520px] border-collapse text-[13px]">
          <thead>
            <tr className="text-left text-[11.5px] uppercase tracking-wide text-faint">
              <th className="pb-2 font-medium">Turma</th>
              <th className="pb-2 text-right font-medium">Alunos</th>
              <th className="pb-2 text-right font-medium">Ativos hoje</th>
              <th className="pb-2 text-right font-medium">Seq. média</th>
              <th className="pb-2 text-right font-medium">Sessões</th>
              <th className="pb-2 text-right font-medium">Tarefas</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.name} className="border-t border-line">
                <td className="py-2 pr-3 font-medium">{row.name}</td>
                <td className="py-2 text-right tabular-nums">{row.alunos}</td>
                <td className="py-2 text-right tabular-nums">{row.ativos}</td>
                <td className="py-2 text-right tabular-nums">{row.streak} d</td>
                <td className="py-2 text-right tabular-nums">{row.sessions}</td>
                <td className="py-2 text-right tabular-nums">
                  {row.done}/{row.total}
                  {row.late > 0 && <span className="ml-1 font-semibold text-danger">· {row.late} atrasada{row.late > 1 ? 's' : ''}</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

/** Exporta a turma em CSV (abre no Excel/Google Sheets), separador pt-BR. */
function exportStudentsCsv(items: ClassStudentSummary[]) {
  const header = ['Aluno', 'Turma', 'Sequência (dias)', 'Sessões', 'Último acesso']
  const rows = items.map((s) => [
    s.name,
    s.className,
    String(s.streak),
    String(s.sessions),
    s.lastSeenAt ? new Date(s.lastSeenAt).toLocaleString('pt-BR') : 'Sem atividade',
  ])
  const csv = [header, ...rows].map((row) => row.map((cell) => `"${cell.replaceAll('"', '""')}"`).join(';')).join('\r\n')
  const blob = new Blob([`\ufeff${csv}`], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `alunos-${new Date().toLocaleDateString('en-CA')}.csv`
  link.click()
  URL.revokeObjectURL(url)
}

/** Baixa o relatório mensal (mês a mês) em CSV para a coordenação abrir
 *  no Excel/Google Sheets — mesmo formato pt-BR do export da turma. */
function exportMonthlyCsv(report: MonthlyReport) {
  const header = [
    'Aluno',
    'Turma',
    'Dias de estudo',
    'Minutos',
    'Desafios',
    'Acertos',
    'Total de questões',
    '% de acerto',
    'Dias com leitura',
    'Melhor simulado',
    'Tarefas entregues',
    'Tarefas atrasadas',
  ]
  const rows = report.items.map((s) => [
    s.name,
    s.className,
    String(s.days),
    String(s.minutes),
    String(s.challenges),
    String(s.correct),
    String(s.total),
    s.total > 0 ? `${Math.round((s.correct / s.total) * 100)}%` : '—',
    String(s.books),
    s.mockBest === null ? '—' : `${s.mockBest}%`,
    String(s.done),
    String(s.late),
  ])
  const csv = [header, ...rows].map((row) => row.map((cell) => `"${cell.replaceAll('"', '""')}"`).join(';')).join('\r\n')
  const blob = new Blob([`\ufeff${csv}`], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `relatorio-${report.month}.csv`
  link.click()
  URL.revokeObjectURL(url)
}

/** O agregado da escola em CSV (mesma régua do relatório mensal). */
function exportSchoolCsv(report: SchoolReport) {
  const header = ['Turma', 'Alunos', 'Ativos em 7 dias', 'Tarefas', 'Concluídas']
  const rows = report.items.map((entry) => [entry.name, String(entry.students), String(entry.activeWeek), String(entry.assignments), String(entry.assignmentsDone)])
  const csv = [header, ...rows].map((row) => row.map((cell) => `"${cell.replaceAll('"', '""')}"`).join(';')).join('\r\n')
  const blob = new Blob([`\ufeff${csv}`], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `escola-${report.school.replace(/[^\w\s-]/g, '').replace(/\s+/g, '-').toLowerCase() || 'relatorio'}.csv`
  link.click()
  URL.revokeObjectURL(url)
}

/** Alertas da turma, export CSV e painel de tarefas da turma. */
function TeacherExtras({ items }: { items: ClassStudentSummary[] }) {
  const toast = useToast()
  const { data: classes } = useTeacherClasses()
  const { data: tasks } = useTeacherAssignments()
  const [classId, setClassId] = useState('')
  const [title, setTitle] = useState('')
  const [note, setNote] = useState('')
  const [dueDay, setDueDay] = useState('')
  // Relatório mensal para a coordenação: mês escolhido + download de CSV.
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7))
  const [reporting, setReporting] = useState(false)
  // Relatório da escola: agregado da coordenação (só números), por escola.
  const [schoolPick, setSchoolPick] = useState('')
  const schoolReport = useQuery({
    queryKey: ['teacherSchool', schoolPick],
    queryFn: () => api<SchoolReport>(`/teacher/school?school=${encodeURIComponent(schoolPick)}`),
    enabled: Boolean(schoolPick),
    staleTime: 30_000,
    retry: false,
  })
  // Escolas das minhas turmas — é por aqui que a coordenação escolhe o recorte.
  const schools = [...new Set((classes?.items ?? []).map((entry) => entry.school.trim()).filter(Boolean))].sort()

  async function downloadMonthlyReport() {
    setReporting(true)
    try {
      const report = await api<MonthlyReport>(`/teacher/report?month=${month}`)
      if (report.items.length === 0) {
        toast('Nenhum aluno vinculado para este relatório')
        return
      }
      exportMonthlyCsv(report)
      toast(`Relatório de ${month} baixado`)
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Não foi possível gerar o relatório')
    } finally {
      setReporting(false)
    }
  }

  const create = useApiMutation(
    () => api<{ ok: boolean }>('/teacher/assignments', { method: 'POST', json: { classId, title, note, dueDay } }),
    ['teacherAssignments'],
    {
      onSuccess: () => {
        toast('Tarefa criada — os alunos veem em Tarefas')
        setTitle('')
        setNote('')
        setDueDay('')
      },
    },
  )
  const remove = useApiMutation((id: string) => api(`/teacher/assignments/${id}`, { method: 'DELETE' }), ['teacherAssignments'], {
    onSuccess: () => toast('Tarefa removida'),
  })

  const classOptions = classes?.items ?? []
  const taskItems = tasks?.items ?? []

  // Baralho da turma: escolher turma + baralho para publicar, e ver o que já
  // foi publicado (o aluno importa do lado dele, em Cartões).
  const [deckClassId, setDeckClassId] = useState('')
  const [deckId, setDeckId] = useState('')
  const myDecks = useDecks()
  const published = useQuery({
    queryKey: ['teacherClassDecks', deckClassId],
    queryFn: () => api<{ items: ClassDeck[] }>(`/teacher/classes/${deckClassId}/decks`),
    enabled: Boolean(deckClassId),
    staleTime: 15_000,
  })
  const publish = useApiMutation(
    () => api<{ ok: boolean }>(`/teacher/classes/${deckClassId}/decks`, { method: 'POST', json: { deckId } }),
    ['teacherClassDecks'],
    {
      onSuccess: () => {
        toast('Baralho publicado — os alunos veem em Cartões')
        setDeckId('')
      },
    },
  )
  const unpublish = useApiMutation(
    (id: string) => api<{ ok: boolean }>(`/teacher/classes/${deckClassId}/decks/${id}`, { method: 'DELETE' }),
    ['teacherClassDecks'],
    { onSuccess: () => toast('Baralho retirado da turma') },
  )
  const publishedItems = published.data?.items ?? []
  const inactive = items.filter((s) => !s.lastSeenAt || Date.now() - s.lastSeenAt > 3 * 86_400_000)

  return (
    <div className="mt-6 flex flex-col gap-3">
      <div className="rounded-card bg-surface p-4 shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-[14px] font-semibold">Alertas e exportação</h2>
          <Button variant="secondary" disabled={items.length === 0} onClick={() => exportStudentsCsv(items)}>
            Exportar CSV da turma
          </Button>
        </div>
        {inactive.length > 0 ? (
          <div className="mt-3 rounded-tile bg-danger-soft p-3">
            <p className="text-[12.5px] font-semibold text-danger">⚠️ Sem atividade há mais de 3 dias ({inactive.length})</p>
            <p className="mt-1 text-[13px] text-muted">
              {inactive.map((s) => `${s.name} (${s.className || 'sem turma'} — ${relTime(s.lastSeenAt)})`).join(' · ')}
            </p>
          </div>
        ) : (
          <p className="mt-3 text-[13px] text-muted">Tudo ativo: ninguém está há mais de 3 dias sem estudar.</p>
        )}
        <div className="mt-3 border-t border-line pt-3">
          <p className="text-[13px] font-medium">Relatório mensal para a coordenação</p>
          <p className="mt-0.5 text-[12.5px] text-muted">
            Um mês inteiro por aluno: dias de estudo, minutos, acertos, leituras, melhor simulado e tarefas — em CSV, pronto para a reunião.
          </p>
          <div className="mt-3 flex flex-wrap items-end gap-2">
            <Field label="Mês">
              <input
                type="month"
                value={month}
                onChange={(e) => setMonth(e.target.value)}
                max={new Date().toISOString().slice(0, 7)}
                className="h-11 w-[170px] rounded-tile border border-line-strong bg-surface px-3 text-[14px] outline-none focus:border-accent"
              />
            </Field>
            <Button variant="secondary" disabled={items.length === 0 || reporting || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)} onClick={downloadMonthlyReport}>
              {reporting ? 'Gerando…' : 'Baixar relatório do mês'}
            </Button>
          </div>
        </div>
        <div className="mt-3 border-t border-line pt-3">
          <p className="text-[13px] font-medium">Relatório da escola para a coordenação</p>
          <p className="mt-0.5 text-[12.5px] text-muted">
            Todas as turmas da mesma escola numa página só — só números, sem nomes de alunos: atividade da semana, tarefas e domínio.
          </p>
          <div className="mt-3 flex flex-wrap items-end gap-2">
            <Field label="Escola">
              <Select value={schoolPick} onChange={(e) => setSchoolPick(e.target.value)} disabled={schools.length === 0}>
                <option value="">{schools.length > 0 ? 'Escolha a escola' : 'Cadastre uma turma com escola'}</option>
                {schools.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </Select>
            </Field>
            <Button variant="secondary" disabled={!schoolReport.data || schoolReport.data.items.length === 0} onClick={() => schoolReport.data && exportSchoolCsv(schoolReport.data)}>
              Baixar CSV da escola
            </Button>
          </div>
          {schoolReport.error && <p className="mt-2 text-[13px] text-danger">{schoolReport.error.message}</p>}
          {schoolReport.data && schoolReport.data.items.length > 0 && (
            <div className="mt-3">
              <div className="flex flex-wrap gap-x-5 gap-y-1 rounded-tile bg-surface-2 px-3 py-2 text-[12.5px] text-muted">
                <span><strong>{schoolReport.data.totals.classes}</strong> turmas</span>
                <span><strong>{schoolReport.data.totals.students}</strong> alunos</span>
                <span><strong>{schoolReport.data.totals.activeWeek}</strong> ativos em 7 dias</span>
                <span><strong>{schoolReport.data.totals.assignmentsDone}/{schoolReport.data.totals.assignments}</strong> tarefas concluídas</span>
                <span><strong>{schoolReport.data.totals.mastery}%</strong> domínio médio</span>
              </div>
              <ul className="mt-2 grid gap-1.5">
                {schoolReport.data.items.map((entry) => (
                  <li key={entry.id} className="flex flex-wrap items-center justify-between gap-x-3 rounded-tile bg-surface-2 px-3 py-2 text-[13px]">
                    <span className="font-medium">{entry.name}</span>
                    <span className="text-[12.5px] text-muted">
                      {entry.students} aluno(s) · {entry.activeWeek} ativo(s) em 7 dias · {entry.assignmentsDone}/{entry.assignments} tarefas
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>

      <div className="rounded-card bg-surface p-4 shadow-card">
        <h2 className="text-[14px] font-semibold">Tarefas da turma</h2>
        <form
          className="mt-3 grid gap-3 sm:grid-cols-2"
          onSubmit={(event) => {
            event.preventDefault()
            if (classId && title.trim()) create.mutate(undefined)
          }}
        >
          <Field label="Turma">
            <Select value={classId} onChange={(e) => setClassId(e.target.value)}>
              <option value="">Escolha a turma</option>
              {classOptions.map((klass) => (
                <option key={klass.id} value={klass.id}>
                  {klass.className}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Título">
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={120}
              placeholder="Ex.: Ler o capítulo 3 e responder as questões"
              className="h-11 w-full rounded-tile border border-line-strong bg-surface px-3 text-[14px] outline-none focus:border-accent"
            />
          </Field>
          <Field label="Orientações (opcional)">
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={400}
              placeholder="Detalhes, página, link…"
              className="h-11 w-full rounded-tile border border-line-strong bg-surface px-3 text-[14px] outline-none focus:border-accent"
            />
          </Field>
          <Field label="Prazo (opcional)">
            <input
              type="date"
              value={dueDay}
              onChange={(e) => setDueDay(e.target.value)}
              className="h-11 w-full rounded-tile border border-line-strong bg-surface px-3 text-[14px] outline-none focus:border-accent"
            />
          </Field>
          <div className="sm:col-span-2 flex items-center justify-between gap-3 border-t border-line pt-3">
            <span className="text-[12px] text-faint">O aluno marca como concluída em Tarefas.</span>
            <Button type="submit" variant="primary" disabled={!classId || !title.trim() || create.isPending}>
              <Plus className="size-4" />
              {create.isPending ? 'Criando…' : 'Criar tarefa'}
            </Button>
          </div>
          {create.error && <p className="text-[13px] text-danger sm:col-span-2">{create.error.message}</p>}
        </form>

        <ul className="mt-4 flex flex-col gap-2">
          {taskItems.map((task) => (
            <li key={task.id} className="flex items-center gap-3 rounded-tile bg-surface-2 px-3 py-2.5">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13.5px] font-medium">{task.title}</span>
                <span className="text-[11.5px] text-faint">
                  {task.className}
                  {task.dueDay ? ` · prazo ${new Date(`${task.dueDay}T12:00:00`).toLocaleDateString('pt-BR')}` : ''} · {task.doneCount}/{task.memberCount} concluíram
                </span>
              </span>
              <button
                type="button"
                onClick={() => remove.mutate(task.id)}
                className="grid size-8 shrink-0 place-items-center rounded-tile border border-line-strong bg-surface text-muted transition-colors hover:border-danger hover:text-danger"
                aria-label="Remover tarefa"
                title="Remover tarefa"
              >
                <Trash2 className="size-4" />
              </button>
            </li>
          ))}
          {taskItems.length === 0 && <li className="text-[13px] text-muted">Nenhuma tarefa criada ainda.</li>}
        </ul>
      </div>

      <div className="rounded-card bg-surface p-4 shadow-card">
        <h2 className="text-[14px] font-semibold">Baralhos da turma 📚</h2>
        <p className="mt-1 text-[12.5px] text-muted">
          Publique um baralho seu: cada aluno importa para os próprios cartões e já pode estudar. Publicar tira uma cópia
          do momento — mexer no baralho original depois não muda o que já foi publicado.
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Field label="Turma">
            <Select value={deckClassId} onChange={(e) => setDeckClassId(e.target.value)}>
              <option value="">Escolha a turma</option>
              {classOptions.map((klass) => (
                <option key={klass.id} value={klass.id}>
                  {klass.className}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Baralho">
            <Select value={deckId} onChange={(e) => setDeckId(e.target.value)} disabled={!deckClassId}>
              <option value="">Escolha o baralho</option>
              {(myDecks.data?.items ?? []).map((deck) => (
                <option key={deck.id} value={deck.id}>
                  {deck.title} ({deck.cardCount} cartões)
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
          <span className="text-[12px] text-faint">
            {deckClassId ? `${publishedItems.length} baralho(s) publicado(s) nesta turma` : 'Escolha a turma para publicar'}
          </span>
          <Button variant="primary" disabled={!deckClassId || !deckId || publish.isPending} onClick={() => publish.mutate(undefined)}>
            <Plus className="size-4" />
            {publish.isPending ? 'Publicando…' : 'Publicar para a turma'}
          </Button>
        </div>
        {publish.error && <p className="mt-2 text-[13px] text-danger">{publish.error.message}</p>}

        <ul className="mt-4 flex flex-col gap-2">
          {publishedItems.map((deck) => (
            <li key={deck.id} className="flex items-center gap-3 rounded-tile bg-surface-2 px-3 py-2.5">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13.5px] font-medium">{deck.title}</span>
                <span className="text-[11.5px] text-faint">
                  {deck.cardCount} cartão(es)
                  {deck.interest ? ` · ${deck.interest}` : ''} · publicado em{' '}
                  {new Date(deck.createdAt).toLocaleDateString('pt-BR')}
                </span>
              </span>
              <button
                type="button"
                onClick={() => unpublish.mutate(deck.id)}
                className="grid size-8 shrink-0 place-items-center rounded-tile border border-line-strong bg-surface text-muted transition-colors hover:border-danger hover:text-danger"
                aria-label="Retirar da turma"
                title="Retirar da turma"
              >
                <Trash2 className="size-4" />
              </button>
            </li>
          ))}
          {deckClassId && published.isLoading && <li className="text-[13px] text-muted">Carregando…</li>}
          {deckClassId && !published.isLoading && publishedItems.length === 0 && (
            <li className="text-[13px] text-muted">Nenhum baralho publicado nesta turma ainda.</li>
          )}
        </ul>
      </div>
    </div>
  )
}

/** Detalhe de um aluno: sequência, sessões, desafios, cartões, metas e o
 *  perfil de estudo (ano, interesses, dificuldades). */
function StudentDetailDialog({ sub, onClose }: { sub: string | null; onClose: () => void }) {
  const { data, isLoading } = useTeacherStudent(sub)
  const student = data?.student
  const yearInfo = SCHOOL_YEARS.find((y) => y.id === (student?.schoolYear as SchoolYear | undefined))

  const stats = student
    ? [
        { label: 'Sequência', value: String(student.streak), unit: student.streak === 1 ? 'dia' : 'dias' },
        { label: 'Sessões', value: String(student.sessions), unit: `${student.minutes} min` },
        { label: 'Desafios', value: String(student.activities.challenges), unit: student.activities.total ? `${student.activities.correct}/${student.activities.total} acertos` : 'feitos' },
        { label: 'Atividades extras', value: String(student.activities.extras), unit: 'feitas' },
        { label: 'Cartões dominados', value: String(student.cardsMastered), unit: student.cardsTotal ? `de ${student.cardsTotal}` : '' },
        { label: 'Metas cumpridas', value: `${student.goals.done}/${student.goals.total}`, unit: '' },
        { label: 'Dias de estudo', value: String(student.days), unit: student.days === 1 ? 'dia' : 'dias' },
        {
          label: 'Listas de livros',
          value: String(student.books.days),
          unit: student.books.last ? `últ. ${new Date(`${student.books.last}T12:00:00`).toLocaleDateString('pt-BR')}` : 'geradas',
        },
        { label: 'Melhor simulado', value: student.mock ? `${student.mock.best}%` : '—', unit: student.mock ? `de ${student.mock.attempts} feito(s)` : 'nunca fez' },
        {
          label: 'Tarefas',
          value: `${student.assignments.done}/${student.assignments.total}`,
          unit: student.assignments.late ? `${student.assignments.late} atrasada(s)` : 'em dia',
        },
      ]
    : []

  return (
    <Dialog open={Boolean(sub)} onClose={onClose} title={student?.name ?? 'Aluno'} description="Progresso de estudo — os dados pessoais ficam com o aluno." width={620}>
      {isLoading && (
        <div className="flex items-center gap-2 py-6 text-[13.5px] text-muted">
          <Spinner className="size-4" />
          Carregando…
        </div>
      )}
      {student && !isLoading && (
        <div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {stats.map((s) => (
              <div key={s.label} className="rounded-tile bg-surface-2 p-3">
                <p className="truncate text-[11.5px] text-faint">{s.label}</p>
                <p className="mt-1 text-[19px] font-bold tabular-nums">
                  {s.value} {s.unit && <span className="text-[11px] font-medium text-faint">{s.unit}</span>}
                </p>
              </div>
            ))}
          </div>
          <p className="mt-2 text-[12.5px] text-muted">Último acesso: {relTime(student.lastSeenAt)}</p>

          {student.assignments.list.length > 0 && (
            <div className="mt-5">
              <p className="text-[13px] font-medium">Tarefas da turma</p>
              <ul className="mt-2 flex flex-col gap-1.5">
                {student.assignments.list.map((task) => (
                  <li key={task.id} className="flex items-center gap-2.5 rounded-tile bg-surface-2 px-3 py-2.5">
                    <span className="min-w-0 flex-1 truncate text-[13px]">{task.title}</span>
                    {task.dueDay && (
                      <span className="shrink-0 text-[11.5px] text-faint tabular-nums">
                        prazo {new Date(`${task.dueDay}T12:00:00`).toLocaleDateString('pt-BR')}
                      </span>
                    )}
                    <span
                      className={cx(
                        'shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold',
                        task.status === 'concluida' && 'bg-success-soft text-success',
                        task.status === 'atrasada' && 'bg-danger-soft text-danger',
                        task.status === 'pendente' && 'bg-surface text-muted',
                      )}
                    >
                      {task.status === 'concluida' ? 'Feita' : task.status === 'atrasada' ? 'Atrasada' : 'Pendente'}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <p className="mt-5 text-[13px] font-medium">Perfil de estudo</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {yearInfo && <span className="rounded-control bg-accent-soft px-3 py-1.5 text-[12.5px] font-medium text-accent">{yearInfo.label} · {yearInfo.stage}</span>}
            {student.interests.map((name) => (
              <span key={name} className="rounded-control bg-surface-2 px-3 py-1.5 text-[12.5px] text-muted">
                Gosta de {name}
              </span>
            ))}
            {student.difficulties.map((name) => (
              <span key={name} className="rounded-control bg-danger-soft px-3 py-1.5 text-[12.5px] text-danger">
                Dificuldade em {name}
              </span>
            ))}
            {student.interests.length === 0 && student.difficulties.length === 0 && !yearInfo && (
              <span className="text-[12.5px] text-faint">O aluno ainda não informou interesses ou dificuldades.</span>
            )}
          </div>

          <NoteEditor key={sub} sub={sub!} initial={student.note} />
        </div>
      )}
      {!student && !isLoading && <p className="py-4 text-[13.5px] text-muted">Aluno não encontrado.</p>}
    </Dialog>
  )
}

/** Anotação particular do professor sobre o aluno: fica com o professor —
 *  o aluno não vê este campo em lugar nenhum do app. */
function NoteEditor({ sub, initial }: { sub: string; initial: string }) {
  const toast = useToast()
  const [value, setValue] = useState(initial)
  const [saved, setSaved] = useState(initial)
  useEffect(() => {
    setValue(initial)
    setSaved(initial)
  }, [sub, initial])
  const save = useApiMutation(
    (note: string) => api<{ ok: boolean }>(`/teacher/students/${sub}/note`, { method: 'PUT', json: { note } }),
    ['teacherStudent', sub],
    {
      onSuccess: (_result, note) => {
        setSaved(note)
        toast('Observação salva')
      },
    },
  )
  const dirty = value.trim() !== saved
  return (
    <div className="mt-5 border-t border-line pt-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-[13px] font-medium">Observação particular</p>
        <span className="text-[11.5px] text-faint">só você vê</span>
      </div>
      <Textarea
        className="mt-2"
        value={value}
        maxLength={1000}
        placeholder="Ex.: combinar com a família sobre as tarefas atrasadas."
        onChange={(event) => setValue(event.target.value)}
        aria-label={`Observação sobre o aluno ${sub}`}
      />
      <div className="mt-2 flex items-center gap-3">
        <Button size="sm" variant="primary" disabled={!dirty || save.isPending} onClick={() => save.mutate(value.trim())}>
          Salvar
        </Button>
        {dirty && <span className="text-[11.5px] text-warning">alteração não salva</span>}
        {!dirty && saved && <span className="text-[11.5px] text-success">observação salva</span>}
        {!dirty && !saved && <span className="text-[11.5px] text-faint">nenhuma observação ainda</span>}
      </div>
    </div>
  )
}

/* ---------------------------------- Turmas ---------------------------------- */

/** Criar turmas, copiar o código e remover — o vínculo é pelo código ou pela
 *  identificação (escola + turma) do aluno. */
export function TeacherClasses() {
  const toast = useToast()
  const { data: classes, isLoading } = useTeacherClasses()
  const [school, setSchool] = useState('')
  const [className, setClassName] = useState('')
  const [copied, setCopied] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)
  const [qrCode, setQrCode] = useState<string | null>(null)

  const create = useApiMutation(() => api<{ ok: boolean }>('/teacher/classes', { method: 'POST', json: { school, className } }), ['teacherClasses'], {
    onSuccess: () => {
      toast('Turma criada — compartilhe o código com a turma')
      setSchool('')
      setClassName('')
    },
  })
  const remove = useApiMutation((id: string) => api(`/teacher/classes/${id}`, { method: 'DELETE' }), ['teacherClasses', 'teacherStudents'], {
    onSuccess: () => {
      setConfirmDelete(null)
      toast('Turma removida')
    },
  })

  const items = classes?.items ?? []
  const schoolOptions = [school, ...SCHOOL_OPTIONS].filter((value, index, all) => value && all.indexOf(value) === index)
  const classOptions = [className, ...SCHOOL_YEARS.map((y) => y.label)].filter((value, index, all) => value && all.indexOf(value) === index)

  async function copyCode(code: string) {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(code)
      toast('Código copiado')
      window.setTimeout(() => setCopied(null), 2000)
    } catch {
      toast('Não consegui copiar — anote o código')
    }
  }

  return (
    <div>
      <h1 className="text-[26px] font-bold tracking-[-0.02em]">Turmas</h1>
      <p className="mt-1 text-[14.5px] text-muted">Crie a turma, compartilhe o código e acompanhe quem entrou.</p>

      <form
        className="mt-5 rounded-card bg-surface p-4 shadow-card"
        onSubmit={(event) => {
          event.preventDefault()
          if (school.trim() && className.trim()) create.mutate(undefined)
        }}
      >
        <p className="text-[13.5px] font-semibold">Nova turma</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Field label="Escola">
            <Select value={school} onChange={(e) => setSchool(e.target.value)}>
              <option value="">Escolha a escola</option>
              {schoolOptions.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Turma">
            <Select value={className} onChange={(e) => setClassName(e.target.value)}>
              <option value="">Escolha o ano</option>
              {classOptions.map((label) => (
                <option key={label} value={label}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <div className="mt-4 flex items-center justify-between gap-3 border-t border-line pt-4">
          <span className="text-[12px] text-faint">O mesmo aluno pode estar em várias turmas.</span>
          <Button type="submit" variant="primary" disabled={!school.trim() || !className.trim() || create.isPending}>
            <Plus className="size-4" />
            {create.isPending ? 'Criando…' : 'Criar turma'}
          </Button>
        </div>
        {create.error && <p className="mt-2 text-[13px] text-danger">{create.error.message}</p>}
      </form>

      <div className="mt-5">
        {isLoading && (
          <div className="flex items-center gap-2 text-[13.5px] text-muted">
            <Spinner className="size-4" />
            Carregando turmas…
          </div>
        )}
        {!isLoading && items.length === 0 && (
          <p className="rounded-card bg-surface p-5 text-[13px] text-muted shadow-card">
            Nenhuma turma ainda — crie a primeira acima.
          </p>
        )}
        <div className="grid gap-2.5 sm:grid-cols-2">
          {items.map((klass) => (
            <div key={klass.id} className="rounded-card bg-surface p-4 shadow-card">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-[14.5px] font-semibold">{klass.className}</p>
                  <p className="truncate text-[12.5px] text-muted">{klass.school}</p>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1.5 rounded-tile bg-accent-soft px-2.5 py-1 text-[12.5px] font-semibold text-accent">
                  <Users className="size-3.5" />
                  {klass.members}
                </span>
              </div>

              <div className="mt-3 flex items-center justify-between gap-3 rounded-tile bg-surface-2 p-3">
                <div>
                  <p className="text-[11px] text-faint">Código da turma</p>
                  <p className="text-[22px] font-bold tracking-[0.22em]">{klass.code}</p>
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => setQrCode(klass.code)}
                    className="grid size-9 place-items-center rounded-tile border border-line-strong bg-surface text-muted transition-colors hover:border-accent hover:text-accent"
                    aria-label="Mostrar o QR do código"
                    title="Mostrar o QR do código"
                  >
                    <QrIcon className="size-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => copyCode(klass.code)}
                    className="grid size-9 place-items-center rounded-tile border border-line-strong bg-surface text-muted transition-colors hover:border-accent hover:text-accent"
                    aria-label="Copiar código"
                    title="Copiar código"
                  >
                    {copied === klass.code ? <Check className="size-4 text-success" /> : <ClipboardCopy className="size-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(klass.id)}
                    className="grid size-9 place-items-center rounded-tile border border-line-strong bg-surface text-muted transition-colors hover:border-danger hover:text-danger"
                    aria-label="Remover turma"
                    title="Remover turma"
                  >
                    <Trash2 className="size-4" />
                  </button>
                </div>
              </div>

              <p className="mt-2 text-[12px] text-faint">
                Os alunos entram em Configurações → Sua turma, digitando este código.
              </p>
            </div>
          ))}
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        onConfirm={() => confirmDelete && remove.mutate(confirmDelete)}
        loading={remove.isPending}
        title="Remover esta turma?"
        description="O vínculo com os alunos é desfeito — os dados de cada aluno continuam intactos com ele."
        confirmLabel="Remover"
      />

      <Dialog open={Boolean(qrCode)} onClose={() => setQrCode(null)} title="QR do código da turma" description="Aponte a câmera do celular: o aluno cai no app com o código já preenchido." width={360}>
        {qrCode && (
          <div className="flex flex-col items-center gap-3 py-2 text-center">
            <div className="rounded-tile border border-line bg-white p-3">
              <QrCode text={`${window.location.origin}/settings?codigo=${qrCode}`} />
            </div>
            <p className="text-[22px] font-bold tracking-[0.22em]">{qrCode}</p>
            <p className="text-[12.5px] text-muted">Também dá para digitar em Configurações → Sua turma.</p>
            <Button
              variant="secondary"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(`${window.location.origin}/settings?codigo=${qrCode}`)
                  toast('Link copiado')
                } catch {
                  toast('Não consegui copiar o link')
                }
              }}
            >
              <ClipboardCopy />
              Copiar link
            </Button>
          </div>
        )}
      </Dialog>
    </div>
  )
}

/** QR do link da turma — módulos desenhados à mão em SVG (sem canvas). */
function QrCode({ text, size = 168 }: { text: string; size?: number }) {
  const grid = useMemo(() => {
    const qr = qrcode(0, 'M')
    qr.addData(text)
    qr.make()
    const count = qr.getModuleCount()
    const dark: string[] = []
    for (let row = 0; row < count; row++) {
      for (let col = 0; col < count; col++) if (qr.isDark(row, col)) dark.push(`${col},${row}`)
    }
    return { count, dark }
  }, [text])
  return (
    <svg
      viewBox={`0 0 ${grid.count} ${grid.count}`}
      width={size}
      height={size}
      shapeRendering="crispEdges"
      role="img"
      aria-label="QR com o link da turma"
    >
      <rect width={grid.count} height={grid.count} fill="#ffffff" />
      {grid.dark.map((key) => {
        const [x, y] = key.split(',')
        return <rect key={key} x={Number(x)} y={Number(y)} width={1} height={1} fill="#0b1220" />
      })}
    </svg>
  )
}
