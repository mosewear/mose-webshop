'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { Link } from '@/i18n/routing'
import { activeSeasonalOffer, SEASONAL_OFFERS } from '@/lib/seasonal-offers'

export function useSeasonalOffer(enabled = true) {
  const [now, setNow] = useState<number>()
  useEffect(() => {
    if (!enabled) return
    let timer: ReturnType<typeof setTimeout>
    const update = () => {
      clearTimeout(timer)
      const timestamp = Date.now()
      setNow(timestamp)
      const next = SEASONAL_OFFERS.flatMap(offer => [offer.startsAt, offer.endsAt])
        .map(value => Date.parse(value)).find(value => value > timestamp)
      if (next) timer = setTimeout(update, Math.min(next - timestamp + 10, 60_000))
    }
    update()
    document.addEventListener('visibilitychange', update)
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', update) }
  }, [enabled])
  return !enabled || now === undefined ? undefined : activeSeasonalOffer(now)
}

export function SeasonalOfferNotice({ locale, enabled = true }: { locale: string; enabled?: boolean }) {
  const offer = useSeasonalOffer(enabled && process.env.NEXT_PUBLIC_SHOPIFY_CHECKOUT_ENABLED === 'true')
  if (!offer) return null
  const en = locale === 'en'
  return (
    <div className="my-3 border-l-4 bg-emerald-50 px-3 py-2.5 text-sm text-gray-950" style={{ borderColor: offer.accent }}>
      <p className="font-bold">{offer.title[en ? 'en' : 'nl']} · {offer.percent}% {en ? 'off' : 'korting'}</p>
      <p className="mt-1 leading-relaxed">{en ? 'Applied automatically at checkout. No code needed.' : 'Wordt automatisch verrekend bij afrekenen. Geen code nodig.'}</p>
      <p className="mt-1 text-xs text-gray-700">{en ? 'Cannot be combined with other discount codes or loyalty points.' : 'Niet te combineren met andere kortingscodes of spaarpunten.'}</p>
    </div>
  )
}

export default function SeasonalOfferBanner({ locale, enabled, children }: {
  locale: string; enabled: boolean; children: ReactNode
}) {
  const offer = useSeasonalOffer(enabled)
  const en = locale === 'en'
  if (!offer) return children
  return (
    <Link href="/shop" id="announcement-banner" className="fixed inset-x-0 top-0 z-50 block text-white"
      style={{ backgroundColor: offer.color }}>
      <div className="mx-auto grid min-h-9 max-w-7xl grid-cols-[1fr_auto] items-center gap-2 px-3 py-1.5 sm:min-h-12 sm:grid-cols-[1fr_auto_1fr] sm:px-6">
        <span className="hidden text-[10px] font-semibold tracking-[0.24em] sm:block" aria-hidden="true" style={{ color: offer.accent }}>MOSE / {en ? 'THE EDIT' : 'DE COLLECTIE'}</span>
        <span className="text-center text-[11px] font-bold uppercase leading-3 tracking-wider sm:text-sm sm:leading-5">
          {offer.title[en ? 'en' : 'nl']} <span className="mx-1" aria-hidden="true" style={{ color: offer.accent }}>·</span>
          {offer.percent}% {en ? 'off everything' : 'korting op alles'}
          <span className="mt-0.5 block text-[9px] font-medium normal-case tracking-normal leading-3 sm:text-[10px]">{en ? 'Automatically applied at checkout' : 'Automatisch verrekend bij afrekenen'}</span>
        </span>
        <span className="justify-self-end whitespace-nowrap text-[10px] font-semibold uppercase tracking-wider sm:text-xs">
          {en ? 'Shop now' : 'Shop nu'} <span aria-hidden="true" style={{ color: offer.accent }}>→</span>
        </span>
      </div>
    </Link>
  )
}
