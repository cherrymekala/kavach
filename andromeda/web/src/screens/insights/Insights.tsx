import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { KavachMark } from '@/components'
import { useInsights } from '@/api/hooks'
import type { InsightRow } from '@/api/types'
import { cn } from '@/lib/cn'

const fmt = (n: number) => n.toLocaleString('en-IN')

// No insurer tab: the scorecard list below already shows every insurer.
type View = 'category' | 'year'

/** One row: label with its award count, "patients won" bar on a muted track, percentage. */
function Bar({ label, row }: { label: string; row: InsightRow }) {
  const { t } = useTranslation()
  const detail = t('insights.rowDetail', {
    total: row.total,
    allowed: row.allowed,
    partly: row.partly_allowed,
    dismissed: row.dismissed,
  })
  return (
    <li className="grid grid-cols-[minmax(0,9rem)_1fr_3rem] items-center gap-3 py-1.5 sm:grid-cols-[14rem_1fr_3rem]" title={detail}>
      <span className="text-sm leading-tight">
        {label}
        {/* The count is always visible: phones have no hover, and small groups need their base shown. */}
        <span className="block text-xs text-muted-foreground tabular-nums">{t('scorecard.awards', { count: row.total, n: fmt(row.total) })}</span>
      </span>
      <span className="relative h-3 rounded-full bg-muted" aria-hidden>
        <span className="absolute inset-y-0 left-0 rounded-full bg-brand" style={{ width: `${row.won_pct}%` }} />
      </span>
      <span className="text-right text-sm font-semibold tabular-nums">{row.won_pct}%</span>
    </li>
  )
}

export function Insights() {
  const { t } = useTranslation()
  const { data, isLoading, error } = useInsights('IN')
  const [view, setView] = useState<View>('category')
  useEffect(() => {
    document.title = `${t('insights.kicker')} | Kavach`
  }, [t])

  if (isLoading) return <div className="py-16 text-center text-sm text-muted-foreground">{t('common.loading')}</div>
  if (error || !data) return <div className="py-16 text-center text-sm text-muted-foreground">{t('insights.unavailable')}</div>

  const rows = { category: data.by_category, year: data.by_year }[view]
  // Grounds are always translated (the headline cards show grounds whatever tab is open).
  const ground = (key: string) => t(`summary.category.${key}`, { defaultValue: key.replace(/_/g, ' ') })
  const label = (key: string) => (view === 'category' ? ground(key) : key)
  const shown = new Set(data.by_year.map((y) => y.key))
  const missingYears: string[] = []
  for (let y = Number(data.period.from); y <= Number(data.period.to); y++) if (!shown.has(String(y))) missingYears.push(String(y))
  const best = data.by_category[0]
  const worst = data.by_category.at(-1)

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8">
      <header className="flex items-center gap-2">
        <KavachMark className="h-7 text-ink" />
        <Link to="/" className="font-display text-lg font-extrabold tracking-[-0.05em]">
          kavach
        </Link>
        <span className="ml-auto text-xs text-muted-foreground">{t('insights.kicker')}</span>
      </header>

      <section className="flex flex-col gap-2">
        <h1 className="text-2xl font-extrabold text-balance">{t('insights.title')}</h1>
        <p className="text-sm text-muted-foreground">
          {t('insights.sub', { total: data.overall.total.toLocaleString('en-IN'), from: data.period.from, to: data.period.to })}
        </p>
      </section>

      <section className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl bg-primary p-5 text-primary-foreground">
          <p className="text-4xl font-extrabold">{data.overall.won_pct}%</p>
          <p className="text-sm opacity-85">{t('insights.overall')}</p>
        </div>
        {best ? (
          <div className="rounded-2xl border border-border bg-card p-5">
            <p className="text-4xl font-extrabold">{best.won_pct}%</p>
            <p className="text-sm text-muted-foreground">{t('insights.best', { ground: ground(best.key) })}</p>
            <p className="mt-1 text-xs text-muted-foreground tabular-nums">{t('scorecard.awards', { count: best.total, n: fmt(best.total) })}</p>
          </div>
        ) : null}
        {worst ? (
          <div className="rounded-2xl border border-border bg-card p-5">
            <p className="text-4xl font-extrabold">{worst.won_pct}%</p>
            <p className="text-sm text-muted-foreground">{t('insights.worst', { ground: ground(worst.key) })}</p>
            <p className="mt-1 text-xs text-muted-foreground tabular-nums">{t('scorecard.awards', { count: worst.total, n: fmt(worst.total) })}</p>
          </div>
        ) : null}
      </section>

      <section className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-extrabold tracking-tight">{t('insights.chartTitle')}</h2>
          <div role="tablist" className="flex rounded-full bg-muted p-1 text-sm">
            {(['category', 'year'] as const).map((v) => (
              <button
                key={v}
                type="button"
                role="tab"
                aria-selected={view === v}
                onClick={() => setView(v)}
                className={cn('h-9 rounded-full px-3', view === v ? 'bg-card font-semibold shadow-sm' : 'text-muted-foreground')}
              >
                {t(`insights.by.${v}`)}
              </button>
            ))}
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          {view === 'year' && missingYears.length ? t('insights.wonYear', { years: missingYears.join(', ') }) : t('insights.won')}
        </p>
        <ul className="flex flex-col">
          {rows.map((r) => (
            <Bar key={r.key} label={label(r.key)} row={r} />
          ))}
        </ul>
        <details className="text-sm">
          <summary className="cursor-pointer font-semibold text-brand">{t('insights.table')}</summary>
          <table className="mt-3 w-full text-left text-xs tabular-nums">
            <thead className="text-muted-foreground">
              <tr>
                <th className="py-1 font-normal">{t(`insights.by.${view}`)}</th>
                <th className="py-1 text-right font-normal">{t('insights.col.total')}</th>
                <th className="py-1 text-right font-normal">{t('insights.col.allowed')}</th>
                <th className="py-1 text-right font-normal">{t('insights.col.partly')}</th>
                <th className="py-1 text-right font-normal">{t('insights.col.dismissed')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key} className="border-t border-border">
                  <td className="py-1 font-sans">{label(r.key)}</td>
                  <td className="py-1 text-right">{r.total}</td>
                  <td className="py-1 text-right">{r.allowed}</td>
                  <td className="py-1 text-right">{r.partly_allowed}</td>
                  <td className="py-1 text-right">{r.dismissed}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      </section>

      {data.insurers?.length ? (
        <section className="flex flex-col gap-3">
          <h2 className="text-xl font-extrabold tracking-tight">{t('scorecard.listTitle')}</h2>
          <p className="text-sm text-muted-foreground">{t('scorecard.listSub')}</p>
          <ul className="grid gap-2 sm:grid-cols-2">
            {data.insurers.map((c) => (
              <li key={c.slug}>
                <Link
                  to={`/insights/insurer/${c.slug}`}
                  className="flex items-center justify-between gap-3 rounded-[20px] bg-card p-4 transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <span className="min-w-0">
                    <span className="block truncate font-bold">{c.key}</span>
                    <span className="text-xs text-muted-foreground">{t('scorecard.awards', { count: c.total, n: fmt(c.total) })}</span>
                  </span>
                  <span className="shrink-0 font-display text-xl font-bold tabular-nums">{c.won_pct}%</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <a href="/guides" className="self-start rounded-full bg-primary px-5 py-3 text-sm font-bold text-primary-foreground">{t('guides.link')}</a>

      <p className="text-xs text-muted-foreground">
        {data.source}. {data.note}
      </p>
    </div>
  )
}
