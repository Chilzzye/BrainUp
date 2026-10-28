import { useRef, useState } from 'react'
import { Camera, Check, ImagePlus, RotateCcw, X } from 'lucide-react'

import { Button, Field, Spinner } from '../components/ui'
import { api, ApiError } from '../lib/api'
import { cx } from '../lib/cx'

interface Correction {
  total: number
  hits: number
  results: { n: number; mark: string; key: string; ok: boolean }[]
}

/** Correção por foto: o aluno fotografe o cartão de resposta da prova de
 *  papel, cola o gabarito oficial e vê certo/errado questão por questão. */
export function Gabarito() {
  const [key, setKey] = useState('')
  const [image, setImage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<Correction | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  function pickFile(file: File | undefined) {
    if (!file) return
    setError(null)
    setResult(null)
    if (!file.type.startsWith('image/')) {
      setError('Escolha uma imagem (JPG, PNG ou WEBP).')
      return
    }
    if (file.size > 6 * 1024 * 1024) {
      setError('Foto grande demais (máximo 6 MB). Tire uma mais de perto ou reduza a qualidade.')
      return
    }
    const reader = new FileReader()
    reader.onload = () => setImage(String(reader.result ?? ''))
    reader.onerror = () => setError('Não consegui ler o arquivo da foto.')
    reader.readAsDataURL(file)
  }

  async function correct() {
    if (!image || !key.trim()) return
    setBusy(true)
    setError(null)
    try {
      const correction = await api<Correction>('/gabarito', { method: 'POST', json: { key, image } })
      setResult(correction)
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Não foi possível corrigir agora.')
    } finally {
      setBusy(false)
    }
  }

  function reset() {
    setResult(null)
    setImage(null)
    setKey('')
    setError(null)
    if (inputRef.current) inputRef.current.value = ''
  }

  const pct = result && result.total > 0 ? Math.round((result.hits / result.total) * 100) : 0

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-bold tracking-[-0.02em]">Correção por foto</h1>
          <p className="mt-1 text-[14.5px] text-muted">
            Fotografe o cartão de resposta da prova de papel e cole o gabarito oficial — a leitura das marcações é da IA.
          </p>
        </div>
        {result && (
          <Button variant="secondary" onClick={reset}>
            <RotateCcw className="size-4" />
            Corrigir outra
          </Button>
        )}
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <section className="rounded-card bg-surface p-5 shadow-card">
          <h2 className="text-[14px] font-semibold">1. Gabarito oficial</h2>
          <p className="mt-0.5 text-[12.5px] text-muted">As respostas certas, como no caderno do professor.</p>
          <Field label="Respostas" className="mt-3">
            <textarea
              value={key}
              onChange={(e) => setKey(e.target.value)}
              rows={3}
              maxLength={800}
              placeholder="Ex.: 1A 2C 3D 4B 5A 6C 7B 8D"
              className="w-full resize-y rounded-tile border border-line-strong bg-surface px-3 py-2.5 text-[14px] outline-none focus:border-accent"
            />
          </Field>
          <p className="mt-1 text-[12px] text-faint">Aceita “1A 2C 3D”, “A, C, D” ou “ACBD” — de 1 a 100 questões.</p>

          <h2 className="mt-5 text-[14px] font-semibold">2. Foto do cartão</h2>
          <p className="mt-0.5 text-[12.5px] text-muted">De perto, com boa luz e sem sombra em cima das marcações.</p>
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(event) => pickFile(event.target.files?.[0])}
          />
          <div className="mt-3 flex items-center gap-3">
            <Button variant="secondary" onClick={() => inputRef.current?.click()}>
              {image ? <ImagePlus className="size-4" /> : <Camera className="size-4" />}
              {image ? 'Trocar foto' : 'Escolher foto'}
            </Button>
            {image && <span className="text-[12.5px] text-faint">Foto pronta para corrigir</span>}
          </div>
          {image && (
            <img
              src={image}
              alt="Cartão de resposta fotografado"
              className="mt-3 max-h-[260px] w-full rounded-tile border border-line object-contain bg-raised"
            />
          )}

          {error && <p className="mt-3 rounded-tile bg-danger-soft p-3 text-[13px] text-danger">{error}</p>}

          <Button
            variant="primary"
            className="mt-4 w-full"
            disabled={!image || key.trim().length < 2 || busy}
            onClick={() => void correct()}
          >
            {busy ? 'Lendo as marcações…' : 'Corrigir prova'}
          </Button>
          {busy && (
            <p className="mt-2 flex items-center justify-center gap-2 text-[12.5px] text-faint">
              <Spinner className="size-4" /> A IA está olhando a foto — leva alguns segundos.
            </p>
          )}
        </section>

        <section className="rounded-card bg-surface p-5 shadow-card">
          <h2 className="text-[14px] font-semibold">Resultado</h2>
          {!result ? (
            <p className="mt-3 text-[13.5px] text-muted">
              Preencha o gabarito e mande a foto — aqui aparece questão por questão, com o que você marcou e o que estava
              certo.
            </p>
          ) : (
            <>
              <div className="mt-3 flex items-baseline gap-2">
                <span className={cx('text-[38px] font-bold tabular-nums tracking-tight', pct >= 70 ? 'text-success' : 'text-warning')}>
                  {result.hits}
                </span>
                <span className="text-[16px] text-muted">de {result.total} · {pct}%</span>
              </div>
              <p className="mt-0.5 text-[13.5px] text-muted">
                {pct === 100
                  ? 'Gabarito perfeito — todas as questões certas.'
                  : pct >= 70
                    ? 'Bom resultado; confira as questões marcadas abaixo.'
                    : 'Vale revisar o conteúdo destas questões.'}
              </p>
              <ul className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {result.results.map((row) => (
                  <li
                    key={row.n}
                    className={cx(
                      'flex items-center gap-2 rounded-tile px-3 py-2.5 text-[13px]',
                      row.ok ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger',
                    )}
                  >
                    {row.ok ? <Check className="size-4 shrink-0" /> : <X className="size-4 shrink-0" />}
                    <span className="tabular-nums font-medium">{row.n}</span>
                    <span className="min-w-0 flex-1 truncate text-muted">
                      {row.mark ? `você: ${row.mark}` : 'em branco'}
                      {!row.ok && ` · certo: ${row.key}`}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-4 text-[12px] text-faint">
                Nada é salvo: é uma conferência do momento. Para guardar o erro para revisar, use o desafio do dia.
              </p>
            </>
          )}
        </section>
      </div>
    </div>
  )
}
