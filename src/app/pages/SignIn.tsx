import { motion } from 'motion/react'
import { ArrowRight, Database } from 'lucide-react'

import { Logo } from '../components/Shell'

export function SignIn() {
  const returnTo = encodeURIComponent(`${window.location.pathname}${window.location.search}`)
  return (
    <div className="flex min-h-screen flex-col">
      <header className="mx-auto flex h-16 w-full max-w-[1120px] items-center px-5 sm:px-8">
        <Logo />
      </header>
      <main className="mx-auto grid w-full max-w-[1120px] flex-1 items-center gap-12 px-5 pb-16 sm:px-8 lg:grid-cols-2">
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }} className="max-w-md">
          <h1 className="text-balance text-[40px] font-bold leading-[1.05] tracking-[-0.03em] sm:text-[52px]">Aprender do seu jeito, evoluir de verdade</h1>
          <p className="mt-4 text-[16px] leading-relaxed text-muted">A BrainUp adapta o conteúdo escolar ao seu perfil e aos seus interesses, tornando o aprendizado mais dinâmico e eficaz. Entre para abrir sua biblioteca de estudos.</p>
          <a
            href={`/auth/freebuff/signin?returnTo=${returnTo}`}
            className="mt-8 inline-flex h-12 items-center gap-2 rounded-control bg-ink px-5 text-[15px] font-medium text-white transition-colors hover:opacity-90"
          >
            <span className="grid size-5 place-items-center rounded-[6px] bg-white text-[11px] font-bold text-[#15141f]">F</span>
            Entrar com Freebuff
            <ArrowRight className="size-4" />
          </a>
          <a
            href="/demo"
            className="mt-3 inline-flex h-12 items-center gap-2 rounded-control border border-line-strong bg-surface px-5 text-[15px] font-medium text-ink transition-colors hover:bg-surface-2"
          >
            Ver uma amostra sem conta
            <ArrowRight className="size-4" />
          </a>
          <p className="mt-4 text-[13px] text-faint">Usa sua conta Freebuff. Nenhuma senha para lembrar — que é justamente o ponto.</p>
          <a href="/privacidade" className="mt-3 inline-block text-[13px] text-muted underline underline-offset-4 hover:text-ink">
            Política de privacidade
          </a>
          <a href="/termos" className="mt-2 block text-[13px] text-muted underline underline-offset-4 hover:text-ink">
            Termos de serviço
          </a>
          <a href="/baixar" className="mt-2 block text-[13px] text-muted underline underline-offset-4 hover:text-ink">
            Baixar o app para Windows
          </a>
        </motion.div>
        <motion.div initial={{ opacity: 0, y: 24, rotate: -2 }} animate={{ opacity: 1, y: 0, rotate: -2 }} transition={{ duration: 0.8, delay: 0.15, ease: [0.22, 1, 0.36, 1] }} className="relative mx-auto hidden w-full max-w-[460px] lg:block">
          <div className="absolute inset-0 translate-x-4 translate-y-4 rotate-3 rounded-[28px] bg-accent-soft" />
          <div className="absolute inset-0 translate-x-2 translate-y-2 rotate-1 rounded-[28px] bg-surface shadow-card" />
          <div className="relative aspect-[5/3] rounded-[28px] bg-surface p-10 shadow-float">
            <p className="text-[13px] text-muted">Biologia celular</p>
            <p className="mt-6 text-[34px] font-bold tracking-tight">Mitocôndria</p>
            <p className="mt-3 text-[16px] text-muted">Produz ATP através da respiração celular</p>
            <div className="absolute bottom-8 left-10 right-10 flex items-center justify-between text-[13px] text-faint">
              <span>12 de 16</span>
              <span className="inline-flex items-center gap-1.5 text-success">
                <span className="round size-2 rounded-full bg-success" />
                Dominado
              </span>
            </div>
          </div>
        </motion.div>
      </main>
    </div>
  )
}

export function SetupNeeded({ message }: { message: string }) {
  return (
    <div className="grid min-h-screen place-items-center p-6">
      <div className="max-w-md text-center">
        <div className="mx-auto grid size-12 place-items-center rounded-card bg-surface-2 text-muted">
          <Database className="size-5" />
        </div>
        <h1 className="mt-4 text-[20px] font-semibold tracking-tight">Quase lá</h1>
        <p className="mt-2 text-[14px] leading-relaxed text-muted">{message}</p>
        <p className="mt-4 text-[13px] text-faint">Para quem cuida do app: falta o armazenamento dos dados — adicione o D1 (DB) e o R2 (FILES) e faça o deploy de novo.</p>
      </div>
    </div>
  )
}
