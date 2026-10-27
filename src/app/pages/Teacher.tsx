import { Check, ClipboardCopy, Flame, Plus, Trash2, Users } from 'lucide-react'
import { useState } from 'react'

import { SCHOOL_YEARS, type ClassStudentSummary, type SchoolYear } from '../../shared/types'
import { SCHOOL_OPTIONS } from '../../shared/schools'
import { Button, ConfirmDialog, Dialog, Field, Select, Spinner, useToast } from '../components/ui'
import { cx } from '../lib/cx'
import { api, useApiMutation, useTeacherAssignments, useTeacherClasses, useTeacherStudent, useTeacherStudents } from '../lib/api'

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

/** Alertas da turma, export CSV e painel de tarefas da turma. */
function TeacherExtras({ items }: { items: ClassStudentSummary[] }) {
  const toast = useToast()
  const { data: classes } = useTeacherClasses()
  const { data: tasks } = useTeacherAssignments()
  const [classId, setClassId] = useState('')
  const [title, setTitle] = useState('')
  const [note, setNote] = useState('')
  const [dueDay, setDueDay] = useState('')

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
        </div>
      )}
      {!student && !isLoading && <p className="py-4 text-[13.5px] text-muted">Aluno não encontrado.</p>}
    </Dialog>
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
    </div>
  )
}
