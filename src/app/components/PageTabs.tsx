import { useSearchParams } from 'react-router'

import { cx } from '../lib/cx'

export type PageTab = { value: string; label: string }

/** Lê a aba ativa da URL (?tab=...): links antigos e o menu lateral continuam
 *  destacando a página certa depois da fusão das abas. */
export function usePageTab(tabs: PageTab[], param = 'tab') {
  const [search, setSearch] = useSearchParams()
  const raw = search.get(param)
  const tab = raw && tabs.some((t) => t.value === raw) ? raw : tabs[0].value
  // Merge no search existente, sem apagar os outros parâmetros: sem isso, uma
  // aba interna (tarefas, ranking) derrubaria o ?secao= da página Progresso.
  const setTab = (value: string) =>
    setSearch(
      (prev) => {
        const next = new URLSearchParams(prev)
        if (value === tabs[0].value) next.delete(param)
        else next.set(param, value)
        return next
      },
      { replace: true },
    )
  return { tab, setTab }
}

/** Segmentos no topo das páginas que juntaram duas abas antigas do menu. */
export function PageTabs({ tabs, value, onChange }: { tabs: PageTab[]; value: string; onChange: (value: string) => void }) {
  return (
    <div className="mb-5 inline-flex gap-1.5 rounded-control bg-surface-2 p-1">
      {tabs.map((tab) => (
        <button
          key={tab.value}
          type="button"
          onClick={() => onChange(tab.value)}
          className={cx(
            'h-9 rounded-[10px] px-4 text-[13px] font-medium transition-colors',
            value === tab.value ? 'bg-surface text-accent shadow-card' : 'text-muted hover:text-fg',
          )}
        >
          {tab.label}
        </button>
      ))}
    </div>
  )
}
