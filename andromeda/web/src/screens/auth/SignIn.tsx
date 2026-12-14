import { useRef, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import type { ConfirmationResult } from 'firebase/auth'
import { RecaptchaVerifier } from 'firebase/auth'
import { KavachMark, KavachPlates, LanguageSwitcher, PhoneOTPForm } from '@/components'
import { auth, mapAuthError, sendOtp } from '@/firebase'
import { useAuth } from '@/auth'

export function SignIn() {
  const location = useLocation()
  // Back to where sign-in interrupted (e.g. a helper's /join/<code> link). Internal paths only.
  const from = (location.state as { from?: string } | null)?.from
  const next = from && from.startsWith('/') && !from.startsWith('//') ? from : '/app'
  const navigate = useNavigate()
  const { t } = useTranslation()
  const { user, loading } = useAuth()
  const [confirmation, setConfirmation] = useState<ConfirmationResult | null>(null)
  const verifierRef = useRef<RecaptchaVerifier | null>(null)

  async function handleSend(phone: string) {
    try {
      verifierRef.current?.clear()
      const verifier = new RecaptchaVerifier(auth(), 'recaptcha-container', { size: 'invisible' })
      verifierRef.current = verifier
      setConfirmation(await sendOtp(phone, verifier))
    } catch (e) {
      throw new Error(mapAuthError(e))
    }
  }

  async function handleVerify(code: string) {
    if (!confirmation) throw new Error('Verification not started. Send a new code.')
    try {
      await confirmation.confirm(code)
      verifierRef.current?.clear()
      navigate(next)
    } catch (e) {
      throw new Error(mapAuthError(e))
    }
  }

  if (loading) {
    return <div className="py-16 text-center text-sm text-muted-foreground">{t('common.loading')}</div>
  }

  if (user) {
    return <Navigate to={next} replace />
  }

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-2">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-full focus:bg-ink focus:px-4 focus:py-2 focus:text-sm focus:font-bold focus:text-background">{t('common.skipToContent')}</a>
      {/* Brand panel — desktop only: the plates assemble above the headline */}
      <div className="relative hidden flex-col justify-between overflow-hidden bg-card px-12 py-12 lg:flex">
        <div className="flex items-center gap-2.5">
          <KavachMark className="h-8 text-ink" />
          <span className="font-display text-xl font-extrabold tracking-[-0.05em]">kavach</span>
        </div>

        <div className="max-w-md">
          <KavachPlates size={220} />
          <h1 className="mt-8 font-display text-[2.6rem] leading-[1.1] font-bold tracking-[-0.03em] text-balance">{t('auth.headline')}</h1>
          <p className="mt-4 text-lg text-muted-foreground">{t('auth.subhead')}</p>
        </div>

        {/* Spacer keeps the pitch centred; the privacy note and links already sit beside the form. */}
        <span aria-hidden />
      </div>

      {/* Form panel */}
      <div className="flex min-h-dvh flex-col bg-page">
        <header className="flex items-center justify-between px-5 py-4 sm:px-8">
          <div className="flex items-center gap-2 lg:hidden">
            <KavachMark className="h-7 text-ink" />
            <span className="font-display text-lg font-extrabold tracking-[-0.05em]">kavach</span>
          </div>
          <div className="ml-auto">
            <LanguageSwitcher />
          </div>
        </header>

        <main id="main" className="flex flex-1 items-center justify-center px-5 pb-10 sm:px-8">
          <div className="w-full max-w-md">
            <div className="mb-6 flex flex-col items-center text-center lg:hidden">
              <KavachPlates size={120} />
              <h1 className="mt-4 font-display text-[1.65rem] leading-[1.15] font-bold tracking-[-0.03em] text-balance">{t('auth.headline')}</h1>
              <p className="mt-3 max-w-[36ch] text-muted-foreground">{t('auth.subhead')}</p>
            </div>

            <div className="rounded-[28px] bg-card p-6 shadow-[0_18px_40px_rgb(46_31_184/0.08)] sm:p-8">
              <h2 className="text-xl font-extrabold tracking-tight">{t('auth.signIn')}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{t('auth.privacy')}</p>
              <div className="mt-5">
                <PhoneOTPForm onSend={handleSend} onVerify={handleVerify} />
              </div>
            </div>

            <Link to="/check" className="group mt-4 block rounded-[20px] bg-accent p-4 text-sm font-bold text-accent-foreground transition hover:-translate-y-0.5 hover:shadow-[0_12px_24px_-16px_var(--color-brand)] motion-reduce:transform-none">{t('check.link')} <span aria-hidden className="inline-block transition-transform group-hover:translate-x-1 motion-reduce:transform-none">→</span></Link>
            <a href="/guides" className="mt-2 inline-block py-2 text-sm font-semibold text-brand underline underline-offset-4 transition-[text-decoration-thickness] hover:decoration-2">{t('guides.link')}</a>
          </div>
        </main>

        <div id="recaptcha-container" />
      </div>
    </div>
  )
}