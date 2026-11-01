import { useQuery } from '@tanstack/react-query'
import { Download, Monitor, ShieldAlert, Smartphone } from 'lucide-react'
import { motion } from 'motion/react'

import { Logo } from '../components/Shell'
import { api } from '../lib/api'
import { cx } from '../lib/cx'

type BuildInfo = { available: boolean; name: string; size: number; builtAt?: number; version?: string | null }

const mb = (bytes: number) => `${Math.round(bytes / (1024 * 1024))} MB`

const downloadButton =
  'inline-flex h-10 select-none items-center gap-2 rounded-control bg-accent px-4 text-[14px] font-semibold text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.15)] transition-colors hover:bg-accent-deep'

/**
 * Download do app de desktop. Pública de propósito: é a página que quem ainda
 * não tem conta abre para levar a BrainUp para o computador.
 */
export function Baixar({ standalone = false }: { standalone?: boolean }) {
  const info = useQuery({
    queryKey: ['appBuild'],
    queryFn: () => api<BuildInfo>('/app-build/info'),
    staleTime: 60_000,
  })
  const ready = info.data?.available === true
  const weight = info.data?.size ? mb(info.data.size) : '110 MB'
  // O servidor diz qual é o artefato (manifesto). Sem manifesto, o nome é só
  // rótulo da instrução — o botão fica desabilitado nesse estado.
  const fileName = info.data?.name || 'BrainUp-Setup.exe'
  const missing = info.isFetched && !ready

  const body = (
    <>
      <div className="grid size-12 place-items-center rounded-card bg-accent-soft text-accent">
        <Monitor className="size-5" />
      </div>
      <h1 className="mt-5 text-[30px] font-bold leading-tight tracking-[-0.02em]">BrainUp para computador</h1>
      <p className="mt-3 text-[15px] leading-relaxed text-muted">
        O mesmo app da web em janela própria: baralhos, simulados, trilha e o boletim da família com um ícone na área de
        trabalho. Sua conta continua igual — é só entrar.
      </p>

      <div className="mt-6 rounded-card border border-line bg-surface p-4 shadow-card">
        <div className="flex flex-wrap items-center gap-3">
          {ready ? (
            <a href="/api/app-build/file" download className={downloadButton}>
              <Download className="size-4" />
              Baixar para Windows
            </a>
          ) : (
            <span className={cx(downloadButton, 'pointer-events-none opacity-50')}>
              <Download className="size-4" />
              Baixar para Windows
            </span>
          )}
          <span className="text-[12.5px] text-faint">
            {missing ? 'Download indisponível no momento.' : info.isFetching ? 'Consultando…' : `${weight} · instalador · atalho na Área de Trabalho`}
          </span>
        </div>
        <ol className="mt-4 space-y-1.5 text-[13px] text-muted">
          <li>
            1. Baixe o instalador <code className="rounded bg-surface-2 px-1">{fileName}</code>.
          </li>
          <li>
            2. Abra o arquivo e clique em <span className="font-medium text-ink">Sim</span> se o Windows pedir
            permissão.
          </li>
          <li>
            3. Pronto: atalho no Menu Iniciar e na Área de Trabalho. Para remover: Configurações → Aplicativos →
            BrainUp.
          </li>
        </ol>

        {/* O SmartScreen assusta mais do que protege aqui: o aviso aparece
            porque o instalador ainda não tem assinatura digital e poucos o
            baixaram. Dizer isso na página evita que alguém desista no meio. */}
        <div className="mt-4 rounded-tile border border-warning/40 bg-warning-soft px-3 py-2.5">
          <p className="flex items-start gap-2 text-[12.5px] leading-relaxed text-warning">
            <ShieldAlert className="mt-0.5 size-4 shrink-0" />
            <span>
              Se o Windows mostrar <span className="font-semibold">“Windows protegeu seu computador”</span>, é o
              SmartScreen avisando que o app é novo e ainda não tem assinatura digital — não é vírus nem o
              antivírus achando algo.
            </span>
          </p>
          <p className="mt-2 text-[12.5px] leading-relaxed text-muted">
            Para instalar mesmo assim, clique em{' '}
            <span className="font-medium text-ink">Mais informações</span> e depois em{' '}
            <span className="font-medium text-ink">Executar assim mesmo</span>.
          </p>
        </div>
      </div>

      <ul className="mt-5 space-y-2 text-[13px] text-muted">
        <li className="flex gap-2">
          <span className="text-accent">•</span> Windows 10 ou superior, 64 bits.
        </li>
        <li className="flex gap-2">
          <span className="text-accent">•</span> Precisa de internet — os dados ficam na nuvem, como no site.
        </li>
        <li className="flex gap-2">
          <span className="text-accent">•</span> O app não pede câmera, microfone nem localização.
        </li>
      </ul>

      {/* APK por fora da Play Store: mesmo motivo do SmartScreen no Windows —
          o app é novo e não passou pela vitrine. Dizer isso aqui evita o desistir. */}
      <div className="mt-6 rounded-card border border-line bg-surface p-4 shadow-card">
        <div className="flex items-center gap-3">
          <div className="grid size-12 place-items-center rounded-card bg-accent-soft text-accent">
            <Smartphone className="size-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-[16px] font-bold tracking-tight">BrainUp no celular</h2>
            <p className="text-[12.5px] text-muted">APK direto, sem Play Store — e sem custo.</p>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <a href="/BrainUp.apk" download className={downloadButton}>
            <Download className="size-4" />
            Baixar BrainUp.apk
          </a>
          <span className="text-[12.5px] text-faint">Android · instalação direta</span>
        </div>

        <ol className="mt-4 space-y-1.5 text-[13px] text-muted">
          <li>
            1. Baixe o <code className="rounded bg-surface-2 px-1">BrainUp.apk</code> — se o Android avisar que o
            arquivo “pode ser prejudicial”, é só o aviso de sempre de um APK vindo de fora da loja.
          </li>
          <li>
            2. Toque em <span className="font-medium text-ink">Instalar</span> e permita “instalar de apps
            desconhecidas” quando o celular perguntar (dá para desligar isso depois).
          </li>
          <li>
            3. Pronto: o ícone do BrainUp fica na tela. As atualizações do app chegam sozinhas, pelo site.
          </li>
        </ol>

        <div className="mt-4 rounded-tile border border-warning/40 bg-warning-soft px-3 py-2.5">
          <p className="flex items-start gap-2 text-[12.5px] leading-relaxed text-warning">
            <ShieldAlert className="mt-0.5 size-4 shrink-0" />
            <span>
              O Android pode mostrar <span className="font-semibold">“app não verificado”</span> — é o mesmo aviso
              do Windows: o APK é novo e está fora da Play Store. Não é vírus.
            </span>
          </p>
        </div>

        <p className="mt-4 text-[12.5px] leading-relaxed text-muted">
          <span className="font-medium text-ink">iPhone?</span> Não precisa de APK: abra o site no Safari →{' '}
          <span className="font-medium">Compartilhar</span> → <span className="font-medium">Adicionar à Tela de
          Início</span>.
        </p>
      </div>
    </>
  )

  if (standalone) {
    return (
      <div className="flex min-h-screen flex-col">
        <header className="mx-auto flex h-16 w-full max-w-[720px] items-center px-5">
          <Logo />
        </header>
        <main className="mx-auto w-full max-w-[720px] flex-1 px-5 pb-16">
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }}>
            {body}
          </motion.div>
          <div className="mt-8 flex gap-4 text-[13px] text-muted">
            <a href="/" className="underline underline-offset-4 hover:text-ink">
              Voltar para o início
            </a>
            <a href="/privacidade" className="underline underline-offset-4 hover:text-ink">
              Política de privacidade
            </a>
          </div>
        </main>
      </div>
    )
  }

  return <div className="mx-auto max-w-[720px] px-1 py-2">{body}</div>
}
