import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { DownloadIcon, Trash2Icon } from 'lucide-react'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Button,
  KavachPlates,
  ShieldHero
} from '@/components'
import { useAuth } from '@/auth'
import { useDeleteCase } from '@/api/hooks'
import { apiBlob } from '@/api/client'
import { downloadBlob } from '@/lib/download'
import { formatMoney } from '@/lib/money'
import type { Case } from '@/api/types'
import { currencyFor } from '@/lib/country'

export function OutcomePanel({ caseId, kase }: { caseId: string; kase: Case }) {
  const navigate = useNavigate()
  const { t } = useTranslation()
  const deleteCase = useDeleteCase()
  const [confirmOpen, setConfirmOpen] = useState(false)
  const { user } = useAuth()
  // Only the patient can erase their data; helpers they invited cannot.
  const isOwner = !user || kase.owner === user.uid
  const [error, setError] = useState<string | null>(null)

  const recovered = kase.amount_recovered
  const currency = currencyFor(kase.country)

  async function handleDownload(path: string, name: string) {
    try {
      downloadBlob(await apiBlob(path), name)
    } catch (e) {
      setError(e instanceof Error ? e.message : t('outcome.errorDownload'))
    }
  }

  async function handleDelete() {
    setError(null)
    try {
      await deleteCase.mutateAsync(caseId)
      navigate('/app', { replace: true })
    } catch (e) {
      setError(e instanceof Error ? e.message : t('outcome.errorDelete'))
      setConfirmOpen(false)
    }
  }

  return (
    <section className="flex flex-col gap-6">
      <KavachPlates size={200} celebrate className="mx-auto" />
      <ShieldHero
        eyebrow={t('outcome.congrats')}
        footer={recovered != null ? t('outcome.recovered') : t('outcome.sub')}
      >
        {recovered != null ? <span className="text-5xl tabular-nums">{formatMoney(recovered, currency)}</span> : t('outcome.congrats')}
      </ShieldHero>

      <div className="flex flex-col gap-3">
        <h3 className="text-xl font-extrabold tracking-tight">{t('outcome.download')}</h3>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => handleDownload(`/cases/${caseId}/letter.pdf`, 'appeal-letter.pdf')}>
            <DownloadIcon className="size-4" aria-hidden />
            {t('letter.title')}
          </Button>
          <Button onClick={() => handleDownload(`/cases/${caseId}/filing.pdf`, 'filing-pack.pdf')}>
            <DownloadIcon className="size-4" aria-hidden />
            {t('filing.pack')}
          </Button>
        </div>
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
      </div>

      {isOwner ? (
        // Downloading comes first; deleting stays clearly destructive but quieter (it is confirmed in a dialog).
        <div className="flex flex-col gap-3 border-t border-rule/60 pt-6">
          <p className="text-sm text-muted-foreground">{t('outcome.deleteSub')}</p>
          <Button
            variant="outline"
            className="self-start border-destructive/40 text-destructive hover:bg-destructive/5 hover:text-destructive"
            onClick={() => setConfirmOpen(true)}
          >
            <Trash2Icon className="size-4" aria-hidden />
            {t('outcome.delete')}
          </Button>
        </div>
      ) : null}

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('outcome.deleteConfirm')}</AlertDialogTitle>
            <AlertDialogDescription>{t('outcome.deleteConfirmSub')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
            <Button variant="destructive" onClick={handleDelete} loading={deleteCase.isPending}>
              {t('outcome.delete')}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  )
}