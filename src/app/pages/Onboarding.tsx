import { motion } from 'motion/react'
import { ArrowRight } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'

import { BRAND, INTERESTS, SCHOOL_YEARS, subjectsForYear, type SchoolYear } from '../../shared/types'
import { SCHOOL_OPTIONS, SCHOOL_SUGGESTIONS, UFS } from '../../shared/schools'
import { api, useApiMutation, useMe } from '../lib/api'
import { cx } from '../lib/cx'
import { Button, Input, Select, Spinner } from '../components/ui'
import { Logo } from '../components/Shell'

type Msg = { from: 'bot' | 'user'; text: string }
type Step = 'role' | 'interests' | 'year' | 'school' | 'difficulties' | 'teacher' | 'consent' | 'confirm' | 'entering'

/**
 * The welcome chat: shown once, before the main interface, standing in for the
 * "tablet setup" interview — what the student likes, which year they are in
 * (BNCC) and where they struggle, so the base decks and the plan match the
 * content actually studied that year.
 */
export function Onboarding() {
  const navigate = useNavigate()
  const { data: me } = useMe()
  const first = me?.user.name?.split(' ')[0]
  const [messages, setMessages] = useState<Msg[]>([])
  const [step, setStep] = useState<'intro' | Step>('intro')
  const [picked, setPicked] = useState<string[]>([])
  const [year, setYear] = useState<SchoolYear | null>(null)
  const [uf, setUf] = useState('')
  const [school, setSchool] = useState('')
  const [difficult, setDifficult] = useState<string[]>([])
  // Consentimento de responsável (menores): contato + como fica sabendo.
  const [guardianName, setGuardianName] = useState('')
  const [guardianEmail, setGuardianEmail] = useState('')
  const [guardianLink, setGuardianLink] = useState<'email' | 'other'>('email')
  // Professor: registro funcional (comprovação) + escola onde leciona.
  const [isTeacher, setIsTeacher] = useState(false)
  const [registry, setRegistry] = useState('')
  const [teacherSchool, setTeacherSchool] = useState('')
  // Responsável: sem perguntas de estudo — entra com o código do aluno.
  const [isFamily, setIsFamily] = useState(false)

  const finish = useApiMutation(
    (answers: {
      interests: string[]
      schoolYear: SchoolYear | null
      school: string
      difficulties: string[]
      role?: 'teacher' | 'family'
      registry?: string
      guardian?: { name: string; email: string; link: 'email' | 'other' }
    }) =>
      api<{ ok: boolean }>('/me/onboarding', { method: 'POST', json: answers }),
    ['me', 'decks'],
    { onSuccess: () => navigate('/', { replace: true }) },
  )

  const script: Msg[] = [
    { from: 'bot', text: `Olá${first ? `, ${first}` : ''}! 👋 Eu sou o assistente da ${BRAND}.` },
    { from: 'bot', text: 'Antes de entrarmos, umas perguntinhas rápidas para montar seu plano.' },
    { from: 'bot', text: 'Primeira: você é aluno, professor ou responsável?' },
  ]

  useEffect(() => {
    let cancelled = false
    const timers = script.map((msg, i) =>
      window.setTimeout(() => {
        if (cancelled) return
        setMessages((prev) => [...prev, msg])
        if (i === script.length - 1) setStep('role')
      }, 500 + i * 900),
    )
    return () => {
      cancelled = true
      timers.forEach((t) => window.clearTimeout(t))
    }
    // The intro runs once per mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const say = (text: string) => setMessages((prev) => [...prev, { from: 'bot', text }])
  const ask = (text: string, next: Step, delay = 650) => {
    setMessages((prev) => [...prev, { from: 'user', text }])
    setStep('confirm')
    window.setTimeout(() => {
      say(text)
      setStep(next)
    }, delay)
  }

  function toggle(list: string[], value: string, set: (v: string[]) => void) {
    set(list.includes(value) ? list.filter((i) => i !== value) : [...list, value])
  }

  /** Primeira escolha: aluno segue o chat de study; professor vai direto
   *  para a comprovação (registro funcional + escola) e cai no painel;
   *  responsável cai na área da família e conecta os filhos pelo código. */
  function pickRole(kind: 'student' | 'teacher' | 'family') {
    if (step !== 'role') return
    if (kind === 'student') {
      ask('Sou aluno', 'interests')
      window.setTimeout(() => say('Ótimo! O que você gosta de estudar?'), 700)
      return
    }
    if (kind === 'family') {
      setIsFamily(true)
      setMessages((prev) => [...prev, { from: 'user', text: 'Sou responsável' }])
      setStep('confirm')
      window.setTimeout(() => {
        say('Bem-vindo! Digite o código que o aluno gerou na aba Família para ver o boletim da semana dele.')
        say('Pode entrar — é só colar o código quando abrir o app. 🚀')
        setStep('entering')
        finish.mutate({ interests: [], schoolYear: null, school: '', difficulties: [], role: 'family' })
      }, 650)
      return
    }
    setIsTeacher(true)
    setMessages((prev) => [...prev, { from: 'user', text: 'Sou professor' }])
    setStep('confirm')
    window.setTimeout(() => {
      say(
        me?.teacherApproval
          ? 'Bem-vindo! Me diga seu registro funcional e a escola onde você leciona — depois enviamos um pedido de autorização por e-mail antes de abrir o painel.'
          : 'Bem-vindo! Para liberar o painel da turma, me diga seu registro funcional e a escola onde você leciona.',
      )
      setStep('teacher')
    }, 650)
  }

  function sendTeacher() {
    if (step !== 'teacher' && step !== 'entering') return
    if (step === 'teacher') {
      setMessages((prev) => [...prev, { from: 'user', text: `${registry.trim()} · ${teacherSchool.trim()}` }])
      setStep('entering')
    }
    finish.mutate({
      interests: [],
      schoolYear: null,
      school: teacherSchool.trim(),
      difficulties: [],
      role: 'teacher',
      registry: registry.trim(),
    })
  }

  /** Responsável: papel já escolhido no passo anterior, só concluir. */
  function sendFamily() {
    if (step !== 'entering') setStep('entering')
    finish.mutate({ interests: [], schoolYear: null, school: '', difficulties: [], role: 'family' })
  }

  function sendInterests() {
    if (picked.length === 0 || step !== 'interests') return
    ask(picked.join(', '), 'year')
    // The bot's question for the next step is asked right after the echo.
    window.setTimeout(() => say('Segunda: em qual ano você está?'), 650)
  }

  function pickYear(id: SchoolYear) {
    if (step !== 'year') return
    setYear(id)
    const info = SCHOOL_YEARS.find((y) => y.id === id)
    ask(`${info?.label} — ${info?.stage}`, 'school')
    window.setTimeout(() => say('Terceira: em qual escola você estuda?'), 650)
  }

  function sendSchool() {
    if (step !== 'school') return
    ask(school.trim() || 'Sem escola por enquanto', 'difficulties')
    window.setTimeout(() => say('Última: em quais matérias você tem mais dificuldade?'), 650)
  }

  function sendDifficulties() {
    if (step !== 'difficulties') return
    const text = difficult.length > 0 ? difficult.join(', ') : 'Nenhuma por enquanto'
    setMessages((prev) => [...prev, { from: 'user', text }])
    setStep('confirm')
    // Menor de idade (tudo, menos a 3ª série do EM): antes de criar a conta,
    // o responsável autoriza — nome, contato e como fica sabendo.
    const minor = Boolean(year) && year !== 'em-3'
    window.setTimeout(() => {
      say(
        difficult.length > 0
          ? `Anotado! Vou montar um baralho de ${difficult.length === 1 ? 'cada matéria' : 'cada matéria'} com o conteúdo do seu ano — e dá para ajustar depois nas Configurações.`
          : 'Tudo bem! Você pode contar depois nas Configurações.',
      )
      if (minor) {
        window.setTimeout(() => {
          say('Última perguntinha: quem é o seu responsável legal e como ele fica sabendo dos seus estudos aqui? Menores de idade precisam da autorização dele.')
          setStep('consent')
        }, 900)
      } else {
        say('Seu plano está pronto — boa aprendizagem! 🚀')
        window.setTimeout(() => {
          setStep('entering')
          finish.mutate({ interests: picked, schoolYear: year, school: school.trim(), difficulties: difficult })
        }, 1700)
      }
    }, 700)
  }

  /** Consentimento do responsável: gravado junto do onboarding (e o
   *  PUT /me/consent cobre quem já passou por aqui, pelas Configurações). */
  function sendConsent() {
    if (step !== 'consent') return
    if (guardianName.trim().length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(guardianEmail.trim())) return
    setMessages((prev) => [...prev, { from: 'user', text: `${guardianName.trim()} · ${guardianEmail.trim()}` }])
    setStep('confirm')
    window.setTimeout(() => {
      say('Seu plano está pronto — boa aprendizagem! 🚀')
      setStep('entering')
      finish.mutate({
        interests: picked,
        schoolYear: year,
        school: school.trim(),
        difficulties: difficult,
        guardian: { name: guardianName.trim(), email: guardianEmail.trim().toLowerCase(), link: guardianLink },
      })
    }, 800)
  }

  function skip() {
    if (step === 'entering') return
    setStep('entering')
    finish.mutate({ interests: [], schoolYear: null, school: '', difficulties: [] })
  }

  const waiting = step === 'intro'
  const entering = step === 'entering'

  return (
    <div className="flex min-h-screen flex-col bg-bg">
      <header className="flex h-16 items-center px-5 sm:px-8">
        <Logo />
      </header>

      <main className="mx-auto flex w-full max-w-[640px] flex-1 flex-col px-5 pb-8 sm:px-8">
        <div className="flex flex-1 flex-col justify-end gap-3 py-6">
          {messages.map((msg, i) => (
            <motion.div
              key={i}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
              className={cx('max-w-[85%] rounded-[18px] px-4 py-2.5 text-[14.5px] leading-relaxed', msg.from === 'bot' ? 'self-start bg-surface text-fg shadow-card' : 'self-end bg-accent text-white')}
            >
              {msg.text}
            </motion.div>
          ))}
          {waiting && (
            <div className="inline-flex items-center gap-1.5 self-start rounded-[18px] bg-surface px-4 py-3.5 shadow-card" aria-label="Escrevendo">
              {[0, 1, 2].map((i) => (
                <span key={i} className="size-1.5 animate-bounce rounded-full bg-faint" style={{ animationDelay: `${i * 0.15}s` }} />
              ))}
            </div>
          )}
          {entering && (
            <div className="mt-3 flex items-center gap-2.5 self-start text-[13.5px] text-muted">
              <Spinner />
              {isFamily ? 'Abrindo seus acompanhamentos…' : isTeacher ? 'Abrindo seu painel…' : 'Criando seus baralhos do ano…'}
            </div>
          )}
          {finish.error && (
            <p className="self-start text-[13px] text-danger">
              {finish.error.message}{' '}
              <button
                type="button"
                className="font-medium underline"
                onClick={() => (isFamily ? sendFamily() : isTeacher ? sendTeacher() : step === 'consent' ? sendConsent() : step === 'year' ? pickYear(year ?? 'ef2-7') : step === 'school' ? sendSchool() : step === 'difficulties' ? sendDifficulties() : sendInterests())}
              >
                Tentar de novo
              </button>
            </p>
          )}
        </div>

        {step === 'role' && (
          <div className="border-t border-line pt-5">
            <p className="mb-3 text-[13px] text-muted">Escolha como você vai usar o {BRAND}:</p>
            <div className="grid gap-2.5 sm:grid-cols-3">
              <button
                type="button"
                onClick={() => pickRole('student')}
                className="rounded-card bg-surface p-4 text-left shadow-card transition-colors hover:bg-surface-2"
              >
                <span className="block text-[15px] font-semibold">Sou aluno</span>
                <span className="mt-1 block text-[12.5px] text-muted">Baralhos, atividades e jogos no seu ritmo.</span>
              </button>
              <button
                type="button"
                onClick={() => pickRole('teacher')}
                className="rounded-card bg-surface p-4 text-left shadow-card transition-colors hover:bg-surface-2"
              >
                <span className="block text-[15px] font-semibold">Sou professor</span>
                <span className="mt-1 block text-[12.5px] text-muted">Painel da turma: acompanhe o progresso dos seus alunos.</span>
              </button>
              <button
                type="button"
                onClick={() => pickRole('family')}
                className="rounded-card bg-surface p-4 text-left shadow-card transition-colors hover:bg-surface-2"
              >
                <span className="block text-[15px] font-semibold">Sou responsável</span>
                <span className="mt-1 block text-[12.5px] text-muted">Acompanhe a semana do aluno pelo código dele.</span>
              </button>
            </div>
          </div>
        )}

        {step === 'teacher' && (
          <div className="border-t border-line pt-5">
            <p className="text-[13px] font-medium">Registro funcional</p>
            <p className="mt-0.5 text-[12px] text-faint">Como aparece na escola ou no conselho — usamos só para confirmar que é professor.</p>
            <Input className="mt-2" placeholder="Ex.: matrícula, registro no conselho…" value={registry} maxLength={60} onChange={(e) => setRegistry(e.target.value)} />

            <p className="mt-4 text-[13px] font-medium">Escola onde você leciona</p>
            <Input className="mt-2" placeholder="Nome da escola" value={teacherSchool} maxLength={80} onChange={(e) => setTeacherSchool(e.target.value)} />
            <div className="mt-2 flex flex-wrap gap-2">
              {SCHOOL_OPTIONS.map((name) => (
                <button
                  key={name}
                  type="button"
                  aria-pressed={teacherSchool === name}
                  onClick={() => setTeacherSchool(teacherSchool === name ? '' : name)}
                  className={cx('h-8 rounded-control px-3 text-[12.5px] font-medium transition-colors', teacherSchool === name ? 'bg-accent text-white' : 'border border-line-strong bg-surface text-muted hover:text-fg')}
                >
                  {name}
                </button>
              ))}
            </div>

            {me?.teacherApproval && (
              <p className="mt-4 rounded-tile bg-accent-soft px-3 py-2 text-[12.5px] leading-relaxed text-accent">
                Ao concluir, enviamos um pedido de autorização por e-mail: o painel da turma abre assim que ele for aprovado.
              </p>
            )}

            <div className="mt-4 flex items-center justify-between gap-3">
              <span className="text-[12px] text-faint">Seus dados ficam só nesta conta.</span>
              <Button variant="primary" onClick={sendTeacher} disabled={registry.trim().length < 4 || teacherSchool.trim().length < 2}>
                {me?.teacherApproval ? 'Pedir autorização' : 'Abrir meu painel'}
                <ArrowRight />
              </Button>
            </div>
          </div>
        )}

        {step === 'interests' && (
          <div className="border-t border-line pt-5">
            <div className="flex flex-wrap gap-2">
              {INTERESTS.map((name) => {
                const on = picked.includes(name)
                return (
                  <button
                    key={name}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggle(picked, name, setPicked)}
                    className={cx('h-9 rounded-control px-3.5 text-[13.5px] font-medium transition-colors', on ? 'bg-accent text-white' : 'border border-line-strong bg-surface text-muted hover:text-fg')}
                  >
                    {name}
                  </button>
                )
              })}
            </div>
            <div className="mt-4 flex items-center justify-between gap-3">
              <button type="button" onClick={skip} className="text-[13px] text-faint transition-colors hover:text-muted">
                Pular por enquanto
              </button>
              <Button variant="primary" onClick={sendInterests} disabled={picked.length === 0}>
                {picked.length > 0 ? 'Continuar' : 'Escolha pelo menos um'}
                <ArrowRight />
              </Button>
            </div>
          </div>
        )}

        {step === 'year' && (
          <div className="border-t border-line pt-5">
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {SCHOOL_YEARS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={year === item.id}
                  onClick={() => pickYear(item.id)}
                  className={cx(
                    'rounded-control border px-2.5 py-2 text-left transition-colors',
                    year === item.id ? 'border-accent bg-accent-soft' : 'border-line-strong bg-surface hover:border-accent/50',
                  )}
                >
                  <span className="block text-[13px] font-medium">{item.label}</span>
                  <span className="mt-0.5 block truncate text-[11px] text-faint">{item.stage.replace('Ensino ', '')}</span>
                </button>
              ))}
            </div>
            <div className="mt-4 flex items-center justify-between gap-3">
              <button type="button" onClick={skip} className="text-[13px] text-faint transition-colors hover:text-muted">
                Pular por enquanto
              </button>
            </div>
          </div>
        )}

        {step === 'school' && (
          <div className="border-t border-line pt-5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[13px] font-medium">Estado:</span>
              <Select
                value={uf}
                onChange={(e) => {
                  setUf(e.target.value)
                  setSchool('')
                }}
                className="w-[270px]"
              >
                <option value="">Escolha seu estado (opcional)</option>
                {UFS.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.id} — {u.name} ({u.capital})
                  </option>
                ))}
              </Select>
            </div>

            {uf && (
              <div className="mt-3 flex flex-wrap gap-2">
                {SCHOOL_SUGGESTIONS[uf].map((s) => {
                  const on = school === s.name
                  return (
                    <button
                      key={s.name}
                      type="button"
                      aria-pressed={on}
                      title={`${s.kind === 'publica' ? 'Pública' : 'Privada'} · ${s.city}`}
                      onClick={() => setSchool(on ? '' : s.name)}
                      className={cx('flex h-9 max-w-full items-center gap-1.5 rounded-control px-3 text-[12.5px] font-medium transition-colors', on ? 'bg-accent text-white' : 'border border-line-strong bg-surface text-muted hover:text-fg')}
                    >
                      <span className="max-w-[230px] truncate">{s.name}</span>
                      <span className={cx('text-[10.5px] font-normal', on ? 'text-white/75' : 'text-faint')}>{s.kind === 'publica' ? 'pública' : 'privada'}</span>
                    </button>
                  )
                })}
              </div>
            )}

            <Input
              className="mt-3"
              placeholder="Nome da sua escola (pode digitar livremente)"
              value={school}
              maxLength={80}
              onChange={(e) => setSchool(e.target.value)}
            />

            <div className="mt-4 flex items-center justify-between gap-3">
              <button type="button" onClick={skip} className="text-[13px] text-faint transition-colors hover:text-muted">
                Pular por enquanto
              </button>
              <Button variant="primary" onClick={sendSchool}>
                Continuar
                <ArrowRight />
              </Button>
            </div>
          </div>
        )}

        {step === 'difficulties' && (
          <div className="border-t border-line pt-5">
            <div className="flex flex-wrap gap-2">
              {subjectsForYear(year).map((name) => {
                const on = difficult.includes(name)
                return (
                  <button
                    key={name}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggle(difficult, name, setDifficult)}
                    className={cx('h-9 rounded-control px-3.5 text-[13.5px] font-medium transition-colors', on ? 'bg-accent text-white' : 'border border-line-strong bg-surface text-muted hover:text-fg')}
                  >
                    {name}
                  </button>
                )
              })}
            </div>
            <div className="mt-4 flex items-center justify-between gap-3">
              <button type="button" onClick={skip} className="text-[13px] text-faint transition-colors hover:text-muted">
                Pular por enquanto
              </button>
              <Button variant="primary" onClick={sendDifficulties}>
                {difficult.length > 0 ? `Criar meus baralhos (${difficult.length})` : 'Concluir'}
                <ArrowRight />
              </Button>
            </div>
          </div>
        )}

        {step === 'consent' && (
          <div className="border-t border-line pt-5">
            <p className="text-[13px] font-medium">Responsável legal</p>
            <p className="mt-0.5 text-[12px] text-faint">
              Menores de idade precisam da autorização de um responsável. Guardamos o contato com a data — só isso, e dá para pedir para remover depois nas Configurações.
            </p>
            <Input className="mt-2" placeholder="Nome do responsável" value={guardianName} maxLength={80} onChange={(e) => setGuardianName(e.target.value)} />
            <Input
              className="mt-2"
              type="email"
              placeholder="E-mail do responsável"
              value={guardianEmail}
              maxLength={160}
              onChange={(e) => setGuardianEmail(e.target.value)}
            />
            <p className="mt-4 text-[13px] font-medium">Como o responsável fica sabendo das novidades</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {([
                ['email', 'Recebe e-mails por aqui'],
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
            <div className="mt-4 flex items-center justify-between gap-3">
              <button type="button" onClick={skip} className="text-[13px] text-faint transition-colors hover:text-muted">
                Agora não
              </button>
              <Button
                variant="primary"
                onClick={sendConsent}
                disabled={guardianName.trim().length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(guardianEmail.trim())}
              >
                Autorizar e entrar
                <ArrowRight />
              </Button>
            </div>
          </div>
        )}

        {(step === 'confirm' || entering) && (
          <div className="border-t border-line pt-5">
            <Button onClick={skip} disabled>
              {entering ? 'Entrando…' : 'Finalizando…'}
            </Button>
          </div>
        )}

        {/* Aviso nos formulários (LGPD): as regras e a política ficam à vista
            em todo o cadastro, não só no passo do responsável legal. */}
        <p className="mt-5 border-t border-line pt-4 text-center text-[12.5px] leading-relaxed text-faint">
          Ao continuar, você aceita os{' '}
          <a href="/termos" className="underline underline-offset-4 hover:text-muted">
            Termos de serviço
          </a>{' '}
          e a{' '}
          <a href="/privacidade" className="underline underline-offset-4 hover:text-muted">
            Política de privacidade
          </a>{' '}
          do {BRAND}.
        </p>
      </main>
    </div>
  )
}
