import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { MenuIcon, PlusIcon } from 'lucide-react'
import { KavachMark } from '@/components'
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet'
import { useCases } from '@/api/hooks'
import type { CaseSummary } from '@/api/types'
import { formatMoney } from '@/lib/money'
import { timeAgo } from '@/lib/dates'
import { cn } from '@/lib/cn'
import { AccountStrip } from './AccountStrip'

const DOT: Record<string, string> = {
  ready: 'bg-mint',
  resolved: 'bg-mint',
  analysing: 'bg-amber',
  filed: 'bg-amber',
  escalated: 'bg-amber',
  collecting: 'bg-rail-foreground/40',
}

function CaseList() {
  const navigate = useNavigate()
  const { caseId } = useParams()
  const { t } = useTranslation()
  const { data, error } = useCases()
  const cases = data ?? []
  // The country tag only helps when cases span more than one country.
  const mixedCountries = new Set(cases.map((c) => c.country)).size > 1

  function title(c: CaseSummary): string {
    return c.title || c.insurer || t('workspace.untitled')
  }

  function lastLine(c: CaseSummary): string {
    if (c.last_message) return c.last_message
    return [
      c.diagnosis,
      c.claim_amount != null && c.currency ? formatMoney(c.claim_amount, c.currency) : null,
    ]
      .filter(Boolean)
      .join(' — ')
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2.5 px-4 pt-5">
        <KavachMark className="h-7 text-rail-foreground" />
        <span className="font-display text-lg font-extrabold tracking-[-0.05em] text-rail-foreground">kavach</span>
      </div>

      <div className="px-4 pt-5">
        <button
          type="button"
          onClick={() => navigate('/app')}
          className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-primary text-sm font-bold text-primary-foreground transition-colors hover:bg-primary/90"
        >
          <PlusIcon className="size-4" aria-hidden />
          {t('workspace.newCase')}
        </button>
        <button
          type="button"
          onClick={() => navigate('/join')}
          className="mt-1 min-h-11 w-full text-center text-xs font-semibold text-rail-foreground/70 hover:text-rail-foreground hover:underline"
        >
          {t('share.joinLink')}
        </button>
      </div>

      <p className="px-4 pt-6 text-xs font-medium text-rail-foreground/50">{t('workspace.yourCases')}</p>

      <nav className="mt-2 min-h-0 flex-1 overflow-y-auto px-2 pb-4">
        {error ? (
          <p className="px-2 text-xs text-rail-foreground/60">{t('workspace.loadError')}</p>
        ) : cases.length ? (
          <ul className="flex flex-col gap-0.5">
            {cases.map((c) => {
              const active = c.id === caseId
              return (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => navigate(`/case/${c.id}`)}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'flex w-full flex-col gap-0.5 rounded-2xl px-3 py-2.5 text-left transition-colors',
                      active ? 'bg-accent' : 'hover:bg-rail-foreground/[0.06]',
                    )}
                  >
                    <span className="flex items-center gap-2">
                      <span className={cn('size-1.5 shrink-0 rounded-full', DOT[c.status] ?? 'bg-rail-foreground/30')} aria-hidden />
                      <span className="sr-only">{t(`workspace.status.${c.status}`, { defaultValue: c.status })}:</span>
                      <span className="min-w-0 flex-1 truncate text-sm font-semibold text-rail-foreground">{title(c)}</span>
                      {c.role === 'helper' ? (
                        <span className="shrink-0 rounded-full bg-accent px-2 py-px text-[10px] font-bold text-accent-foreground">
                          {t('share.sharedBadge')}
                        </span>
                      ) : null}
                      {mixedCountries ? (
                        <span className="shrink-0 rounded-full bg-rail-foreground/10 px-2 py-px text-[10px] font-semibold text-rail-foreground/80">
                          {c.country}
                        </span>
                      ) : null}
                    </span>
                    <span className="flex items-center gap-2 pl-3.5 text-xs text-rail-foreground/65">
                      <span className="min-w-0 flex-1 truncate">{lastLine(c)}</span>
                      {c.last_message_at ? <span className="shrink-0">{timeAgo(c.last_message_at)}</span> : null}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="px-2 text-xs text-rail-foreground/50">{t('workspace.noCases')}</p>
        )}
      </nav>

      <div className="border-t border-rail-foreground/10 px-3 py-2">
        <AccountStrip />
      </div>
    </div>
  )
}

export function DocketRail() {
  const [open, setOpen] = useState(false)
  const { t } = useTranslation()

  return (
    <>
      {/* Desktop spine */}
      <aside className="hidden w-72 shrink-0 border-r border-rail-foreground/10 bg-rail md:block">
        <CaseList />
      </aside>

      {/* Mobile: slim bar + sheet */}
      <header className="flex h-14 items-center gap-3 border-b border-line bg-surface px-4 md:hidden">
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={t('workspace.yourCases')}
          className="grid size-11 place-items-center rounded-md hover:bg-muted"
        >
          <MenuIcon className="size-5" aria-hidden />
        </button>
        <KavachMark className="h-6 text-ink" animate={false} />
        <span className="font-display text-lg font-extrabold tracking-[-0.05em]">kavach</span>
      </header>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="left" className="w-72 bg-rail p-0">
          <SheetTitle className="sr-only">{t('workspace.yourCases')}</SheetTitle>
          <CaseList />
        </SheetContent>
      </Sheet>
    </>
  )
}