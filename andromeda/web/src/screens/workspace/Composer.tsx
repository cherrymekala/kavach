import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useQueryClient } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { MicIcon, PaperclipIcon, SendIcon } from 'lucide-react'
import { Button, Input, KavachPlates } from '@/components'
import { caseKey, useAsk, useUploadDocument } from '@/api/hooks'
import type { Case } from '@/api/types'
import { cn } from '@/lib/cn'
import { VoiceIntakeDialog } from './VoiceIntakeDialog'

interface ComposerProps {
  caseId: string
  kase: Case
  variant?: 'hero' | 'dock'
  /** Extra classes for the dock wrapper (positioning, animation). */
  className?: string
}

/** The single input for everything: attach files, ask a question, or add a note. */
export function Composer({ caseId, kase, variant = 'dock', className }: ComposerProps) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const upload = useUploadDocument(caseId)
  const ask = useAsk(caseId)

  const [text, setText] = useState('')
  const [uploading, setUploading] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  // "Tell us by voice" on the new-claim screen lands here with ?voice=1 and opens straight away.
  const [params, setParams] = useSearchParams()
  const [voiceOpen, setVoiceOpen] = useState(params.get('voice') === '1')
  const canSpeak = kase?.status === 'collecting' && !kase?.documents_deleted_at
  const voiceDialog = canSpeak ? (
    <VoiceIntakeDialog
      caseId={caseId}
      open={voiceOpen}
      onClose={() => {
        setVoiceOpen(false)
        if (params.has('voice')) setParams({}, { replace: true })
      }}
    />
  ) : null
  const fileRef = useRef<HTMLInputElement>(null)

  const busy = ask.isPending || uploading.length > 0

  async function handleFiles(files: File[]) {
    if (!files.length) return
    setError(null)
    setUploading(files.map((f) => f.name))
    try {
      for (const f of files) await upload.mutateAsync(f)
      queryClient.invalidateQueries({ queryKey: caseKey(caseId) })
    } catch (e) {
      setError(e instanceof Error ? e.message : t('upload.errorUpload'))
    } finally {
      setUploading([])
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const q = text.trim()
    if (!q || busy) return
    setText('')
    setError(null)
    try {
      // Always answered, even before any upload: the assistant guides the patient from there.
      await ask.mutateAsync({ question: q })
    } catch (err) {
      setError(err instanceof Error ? err.message : t('workspace.ask.error'))
    }
  }

  const input = (
    <form
      onSubmit={submit}
      className={cn(
        'flex items-center gap-1 rounded-full border border-line bg-surface shadow-sm',
        variant === 'hero' ? 'p-2' : 'p-1.5',
      )}
    >
      <input
        ref={fileRef}
        type="file"
        multiple
        accept="image/*,application/pdf,.txt"
        className="sr-only"
        onChange={(e) => {
          handleFiles(Array.from(e.target.files ?? []))
          e.target.value = ''
        }}
      />
      {/* The hero shows a labelled "Tell us by voice" button instead. */}
      {variant === 'hero' ? null : (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-11 rounded-full sm:size-9"
          disabled={!canSpeak}
          onClick={() => setVoiceOpen(true)}
          aria-label={t('voice.start')}
          title={t('voice.start')}
        >
          <MicIcon className="size-5" />
        </Button>
      )}
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-11 rounded-full sm:size-9"
        aria-label={t('workspace.composer.attach')}
        title={t('workspace.composer.attach')}
        onClick={() => fileRef.current?.click()}
      >
        <PaperclipIcon className="size-5" />
      </Button>
      <Input
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={t('workspace.composer.placeholder')}
        className="h-9 flex-1 border-0 bg-transparent px-2 shadow-none focus-visible:ring-0 dark:bg-transparent"
      />
      <Button
        type="submit"
        size="icon"
        className="size-11 rounded-full sm:size-9"
        disabled={!text.trim() || busy}
        loading={ask.isPending}
        aria-label={t('workspace.composer.send')}
      >
        {!ask.isPending ? <SendIcon className="size-4" /> : null}
      </Button>
    </form>
  )

  if (variant === 'hero') {
    return (
      <div className="flex w-full flex-col items-center gap-6 text-center">
        <KavachPlates size={150} />
        <div>
          <h2 className="font-display text-[1.65rem] leading-tight font-bold tracking-[-0.03em]">{t('workspace.composer.heroTitle')}</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{t('workspace.composer.heroSub')}</p>
        </div>
        <div className="w-full max-w-xl">{input}</div>
        <Button variant="outline" className="h-11" onClick={() => setVoiceOpen(true)} disabled={!canSpeak}>
          <MicIcon aria-hidden />
          {t('voice.start')}
        </Button>
        <p className="text-xs text-muted-foreground">{t('upload.limits')}</p>
        {uploading.length ? <p className="text-sm text-muted-foreground">{uploading.join(', ')}…</p> : null}
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        {voiceDialog}
      </div>
    )
  }

  return (
    <div className={cn('flex flex-col gap-2', className)}>
      {input}
      {uploading.length ? <p className="px-2 text-xs text-muted-foreground">Uploading {uploading.join(', ')}…</p> : null}
      {error ? <p className="px-2 text-sm text-destructive">{error}</p> : null}
      {voiceDialog}
    </div>
  )
}