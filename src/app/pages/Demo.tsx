import { useEffect, useState } from 'react'
import { ArrowRight, Check, X } from 'lucide-react'

import { Logo } from '../components/Shell'
import { Button } from '../components/ui'

/** Amostra sem conta: quatro perguntas fixas no formato do desafio do dia,
 *  entregues sem sessão e sem chamada de IA — quem chega na tela de entrada
 *  pode experimentar antes de criar conta. O conteúdo é estático de
 *  propósito: sem cota, sem espera e sem depender do provedor de IA. */
type Question = {
  subject: string
  kind: string
  prompt: string
  options: { label: string; ok: boolean }[]
  explain: string
}

const QUESTIONS: Question[] = [
  {
    subject: 'Biologia',
    kind: 'Múltipla escolha',
    prompt: 'Qual parte da célula produz a energia que a célula usa?',
    options: [
      { label: 'O núcleo', ok: false },
      { label: 'A mitocôndria', ok: true },
      { label: 'O ribossomo', ok: false },
      { label: 'A membrana', ok: false },
    ],
    explain:
      'A mitocôndria faz a respiração celular e gera o ATP, a energia que alimenta a célula. O núcleo guarda o DNA e o ribossomo monta proteínas.',
  },
  {
    subject: 'Matemática',
    kind: 'Verdadeiro ou falso',
    prompt: 'Todo número par é divisível por 2.',
    options: [
      { label: 'Verdadeiro', ok: true },
      { label: 'Falso', ok: false },
    ],
    explain: 'É a definição de número par: na divisão por 2 sobra zero (0, 2, 4, 6…). Os ímpares são os que sobram 1.',
  },
  {
    subject: 'Português',
    kind: 'Complete a frase',
    prompt: 'Complete: “Ontem eu ___ à escola cedo.”',
    options: [
      { label: 'vou', ok: false },
      { label: 'fui', ok: true },
      { label: 'irei', ok: false },
      { label: 'ia', ok: false },
    ],
    explain:
      '“Ontem” marca uma ação concluída em um momento certo — é o pretérito perfeito do verbo ir: “fui”.',
  },
  {
    subject: 'Geografia',
    kind: 'Múltipla escolha',
    prompt: 'Qual é o maior bioma do Brasil em extensão?',
    options: [
      { label: 'O Cerrado', ok: false },
      { label: 'A Amazônia', ok: true },
      { label: 'A Mata Atlântica', ok: false },
      { label: 'A Caatinga', ok: false },
    ],
    explain: 'A Floresta Amazônica cobre cerca de metade do território nacional. O Cerrado é o segundo maior bioma.',
  },
]

const LETTERS = ['A', 'B', 'C', 'D']

/** Página pública da amostra (/demo). Fora do login ela se sustenta sozinha,
 *  com cabeçalho e volta; logada, entra direto no lugar, sem cabeçalho extra. */
export function Demo({ standalone = false }: { standalone?: boolean }) {
  const [step, setStep] = useState<number | 'intro' | 'done'>('intro')
  const [picked, setPicked] = useState<number | null>(null)
  const [answers, setAnswers] = useState<boolean[]>([])

  const question = typeof step === 'number' ? QUESTIONS[step] : null
  // Índice estável para o contador "X de 4" (o TS não estreita `step` no JSX).
  const index = typeof step === 'number' ? step : 0
  const score = answers.filter(Boolean).length

  function choose(index: number) {
    if (picked !== null || !question) return
    setPicked(index)
    setAnswers((prev) => [...prev, question.options[index].ok])
  }

  function next() {
    if (typeof step !== 'number') return
    if (step + 1 >= QUESTIONS.length) setStep('done')
    else {
      setStep(step + 1)
      setPicked(null)
    }
  }

  function restart() {
    setStep('intro')
    setPicked(null)
    setAnswers([])
  }

  // As teclas 1–4 respondem, como no desafio de verdade.
  useEffect(() => {
    if (!question || picked !== null) return
    const onKey = (event: KeyboardEvent) => {
      const index = Number(event.key) - 1
      if (event.key >= '1' && event.key <= String(question.options.length) && index >= 0) choose(index)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const verdict =
    score === QUESTIONS.length
      ? 'Perfeito — você acertou todas.'
      : score === QUESTIONS.length - 1
        ? 'Muito bem: só escapou uma.'
        : score >= 2
          ? 'Bom começo — metade da banca ou mais.'
          : 'É assim que se aprende: leia a explicação e tente de novo.'

  const content = (
    <div className="mx-auto max-w-[720px] pb-16 pt-2">
      {step === 'intro' && (
        <div className="rounded-card bg-surface p-6 shadow-card sm:p-8">
          <span className="inline-flex items-center rounded-tile bg-accent-soft px-2.5 py-1 text-[12px] font-semibold text-accent">
            Amostra sem conta
          </span>
          <h1 className="mt-3 text-[26px] font-bold leading-tight tracking-[-0.02em]">
            Experimente uma atividade antes de entrar
          </h1>
          <p className="mt-2 text-[15px] leading-relaxed text-muted">
            É o mesmo formato do desafio do dia — só que com perguntas de exemplo. Sem cadastro, sem login.
          </p>
          <div className="mt-4 flex flex-col gap-1.5 text-[14px] leading-relaxed text-muted">
            <span>• Quatro perguntas de matérias diferentes, com a explicação depois de cada resposta.</span>
            <span>• Leva menos de um minuto — e não guarda nada: sem conta, o resultado não fica salvo.</span>
            <span>• Com conta, o app monta as perguntas com o seu ano e as suas matérias.</span>
          </div>
          <Button onClick={() => setStep(0)} className="mt-6">
            Começar a amostra
          </Button>
        </div>
      )}

      {question && (
        <div className="rounded-card bg-surface p-6 shadow-card sm:p-8">
          <div className="flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2 text-[12.5px]">
              <span className="rounded-tile bg-accent-soft px-2 py-1 font-semibold text-accent">{question.subject}</span>
              <span className="text-faint">{question.kind}</span>
            </span>
            <span className="text-[12.5px] text-faint">
              {index + 1} de {QUESTIONS.length}
            </span>
          </div>

          <h2 className="mt-4 text-[19px] font-semibold leading-snug tracking-tight">{question.prompt}</h2>

          <div className="mt-4 flex flex-col gap-2">
            {question.options.map((option, index) => {
              const answered = picked !== null
              const chosen = picked === index
              const state = !answered
                ? 'border-line-strong hover:border-accent hover:bg-accent-soft'
                : option.ok
                  ? 'border-success bg-success-soft'
                  : chosen
                    ? 'border-danger bg-danger-soft'
                    : 'border-line-strong opacity-60'
              return (
                <button
                  key={option.label}
                  type="button"
                  disabled={answered}
                  onClick={() => choose(index)}
                  className={`flex items-center gap-3 rounded-control border px-4 py-3 text-left text-[14.5px] transition-colors ${state}`}
                >
                  <span className="grid size-6 shrink-0 place-items-center rounded-tile bg-surface-2 text-[12px] font-semibold text-muted">
                    {LETTERS[index]}
                  </span>
                  <span className="min-w-0 flex-1 font-medium">{option.label}</span>
                  {answered && option.ok && <Check className="size-4 shrink-0 text-success" aria-hidden />}
                  {answered && chosen && !option.ok && <X className="size-4 shrink-0 text-danger" aria-hidden />}
                </button>
              )
            })}
          </div>

          {picked === null ? (
            <p className="mt-3 text-[12.5px] text-faint">
              Dica: as teclas {question.options.length === 2 ? '1 e 2' : '1–4'} também respondem.
            </p>
          ) : (
            <div
              className={`mt-4 rounded-tile border p-4 ${
                question.options[picked].ok ? 'border-success/40 bg-success-soft' : 'border-danger/40 bg-danger-soft'
              }`}
            >
              <p
                className={`text-[13.5px] font-semibold ${
                  question.options[picked].ok ? 'text-success' : 'text-danger'
                }`}
              >
                {question.options[picked].ok
                  ? 'Acertou!'
                  : `Ainda não — a resposta certa é “${question.options.find((option) => option.ok)?.label}”.`}
              </p>
              <p className="mt-1 text-[13.5px] leading-relaxed text-muted">{question.explain}</p>
              <Button onClick={next} className="mt-3">
                {index + 1 >= QUESTIONS.length ? 'Ver resultado' : 'Próxima pergunta'}
                <ArrowRight className="size-4" />
              </Button>
            </div>
          )}
        </div>
      )}

      {step === 'done' && (
        <div className="rounded-card bg-surface p-6 shadow-card sm:p-8">
          <span className="inline-flex items-center rounded-tile bg-accent-soft px-2.5 py-1 text-[12px] font-semibold text-accent">
            Amostra concluída
          </span>
          <p className="mt-3 text-[40px] font-bold tracking-tight">
            {score}
            <span className="text-[20px] font-medium text-faint"> de {QUESTIONS.length}</span>
          </p>
          <p className="mt-1 text-[15px] text-muted">{verdict}</p>

          <div className="mt-5 rounded-tile border border-line-strong bg-surface-2 p-4">
            <p className="text-[14.5px] font-semibold">Gostou?</p>
            <p className="mt-1 text-[14px] leading-relaxed text-muted">
              Com uma conta gratuita o app monta o desafio do dia com o seu ano, as matérias com dificuldade e os seus
              interesses — e guarda sua sequência, progresso e tudo mais.
            </p>
            <a
              href="/"
              className="mt-3 inline-flex h-11 items-center gap-2 rounded-control bg-ink px-5 text-[14.5px] font-medium text-white transition-colors hover:opacity-90"
            >
              Entrar ou criar conta
              <ArrowRight className="size-4" />
            </a>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-4 text-[13px]">
            <button type="button" onClick={restart} className="font-medium text-accent underline underline-offset-4">
              Refazer a amostra
            </button>
            <a href="/privacidade" className="text-muted underline underline-offset-4 hover:text-ink">
              Política de privacidade
            </a>
            <a href="/" className="text-muted underline underline-offset-4 hover:text-ink">
              Voltar ao início
            </a>
          </div>
        </div>
      )}
    </div>
  )

  // Fora do login a página se sustenta sozinha: marca em cima e volta.
  if (!standalone) return content
  return (
    <div className="min-h-screen">
      <header className="mx-auto flex h-16 w-full max-w-[1120px] items-center justify-between px-5 sm:px-8">
        <Logo />
        <a href="/" className="text-[13px] text-muted underline underline-offset-4 hover:text-ink">
          Voltar
        </a>
      </header>
      <main className="mx-auto w-full px-5 sm:px-8">{content}</main>
    </div>
  )
}
