'use client'

import { useState, useEffect, useMemo, useRef } from 'react'
import { createClient } from '@/lib/supabase/client'
import { ArrowLeft, TrendingUp, Eye, ShoppingCart, Package, Play, MousePointer, MessageCircle, MapPin, RefreshCw } from 'lucide-react'
import Link from 'next/link'
import { formatBedrag } from '@/lib/format-price'
import { resolveDateWindow } from '@/lib/admin-order-metrics'
import type { AdminSalesFunnel } from '@/lib/admin-sales-funnel'

interface ProductPerformance {
  product_id: string
  product_name: string
  views: number | null
  add_to_carts: number | null
  purchases: number
  add_to_cart_rate: number | null
  purchase_rate: number | null
}

interface BehaviorSummary {
  stats: { paidOrdersCount: number; totalRevenue: number }
  funnel: AdminSalesFunnel | null
  behaviorProducts: ProductPerformance[]
  recentPaidOrders: { id: string; reference: string; url: string; date: string; revenue: number; status: string }[]
}

const displayCount = (value: number | null) => value === null ? '—' : String(value)
const displayPercent = (value: number | null) => value === null ? '—' : value.toFixed(1) + '%'

interface RecentEvent {
  id: string
  created_at: string
  event_name: string
  event_properties: any
  device_type: string | null
  country_code?: string | null
}

function countryLabel(code: string | null | undefined): string {
  if (!code || typeof code !== 'string') return '—'
  const upper = code.trim().toUpperCase()
  if (upper.length !== 2 || !/^[A-Z]{2}$/.test(upper)) return '—'
  try {
    const name = new Intl.DisplayNames(['nl'], { type: 'region' }).of(upper)
    return name ? `${upper} · ${name}` : upper
  } catch {
    return upper
  }
}

const CURRENCY_FMT = new Intl.NumberFormat('nl-NL', {
  style: 'currency',
  currency: 'EUR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

function shortenUrl(raw: unknown): string | null {
  if (typeof raw !== 'string' || !raw) return null
  try {
    const u = new URL(raw)
    const path = u.pathname + (u.search || '')
    return path.length > 60 ? path.slice(0, 57) + '…' : path
  } catch {
    return raw.length > 60 ? raw.slice(0, 57) + '…' : raw
  }
}

/**
 * Render a meaningful detail string per event type. Purchase events in
 * particular used to show '-' because their payload doesn't carry
 * `product_name` / `page_url`; now admins immediately see order ref + value.
 */
function formatEventDetail(event: RecentEvent): string {
  const props = (event.event_properties ?? {}) as Record<string, unknown>
  switch (event.event_name) {
    case 'purchase': {
      const orderId = typeof props.order_id === 'string' ? props.order_id : ''
      const ref = orderId ? `#${orderId.slice(0, 8).toUpperCase()}` : null
      const value = typeof props.value === 'number' ? CURRENCY_FMT.format(props.value) : null
      const items = typeof props.items_count === 'number' ? `${props.items_count} items` : null
      const parts = [ref, value, items].filter(Boolean) as string[]
      return parts.length ? parts.join(' · ') : '—'
    }
    case 'add_to_cart': {
      const name = typeof props.product_name === 'string' ? props.product_name : null
      const qty = typeof props.quantity === 'number' ? `×${props.quantity}` : null
      const price = typeof props.price === 'number' ? CURRENCY_FMT.format(props.price) : null
      const parts = [name, qty, price].filter(Boolean) as string[]
      return parts.length ? parts.join(' · ') : '—'
    }
    case 'product_view':
      return typeof props.product_name === 'string' && props.product_name ? props.product_name : '—'
    case 'page_view': {
      // De route zonder taalprefix, zodat /nl/shop en /en/shop hetzelfde lezen.
      // Zonder deze tak viel page_view in de default, die naar
      // `props.page_url` kijkt. Dat veld staat als KOLOM op de rij en niet in
      // de eigenschappen, dus elke paginaweergave toonde een streepje.
      const route = typeof props.route === 'string' ? props.route : null
      const path = typeof props.path === 'string' ? props.path : null
      return route || path || '—'
    }
    case 'checkout_started': {
      const value = typeof props.value === 'number' ? CURRENCY_FMT.format(props.value) : null
      const items = typeof props.items_count === 'number' ? `${props.items_count} items` : null
      const parts = [value, items].filter(Boolean) as string[]
      return parts.length ? parts.join(' · ') : '—'
    }
    case 'chat_opened':
    case 'chat_closed':
      return shortenUrl(props.page_url) ?? '—'
    default:
      return shortenUrl(props.page_url) ?? '—'
  }
}

const EVENT_FILTERS: Array<{ value: 'all' | string; label: string }> = [
  { value: 'all', label: 'Alle events' },
  { value: 'purchase', label: 'purchase' },
  { value: 'checkout_started', label: 'checkout_started' },
  { value: 'add_to_cart', label: 'add_to_cart' },
  { value: 'product_view', label: 'product_view' },
  { value: 'page_view', label: 'page_view' },
  { value: 'chat_opened', label: 'chat_opened' },
  { value: 'chat_closed', label: 'chat_closed' },
]

const FEED_LIMIT = 50
const FEED_REFRESH_MS = 15_000

interface ChatStats {
  opens_today: number
  opens_7d: number
  opens_30d: number
  closes_today: number
  closes_7d: number
  closes_30d: number
}

export default function BehaviorAnalyticsPage() {
  const [loading, setLoading] = useState(true)
  const [timeRange, setTimeRange] = useState<'7d' | '30d' | '90d'>('30d')
  const [summary, setSummary] = useState<BehaviorSummary | null>(null)
  const [summaryError, setSummaryError] = useState('')
  const [refreshVersion, setRefreshVersion] = useState(0)
  const [recentEvents, setRecentEvents] = useState<RecentEvent[]>([])
  const [chatStats, setChatStats] = useState<ChatStats | null>(null)
  const [eventFilter, setEventFilter] = useState<string>('all')
  const [feedRefreshing, setFeedRefreshing] = useState(false)
  const [feedLastUpdate, setFeedLastUpdate] = useState<Date | null>(null)
  const supabase = useMemo(() => createClient(), [])
  const feedInFlight = useRef(false)
  const feedFailures = useRef(0)
  const nextFeedAttempt = useRef(0)
  const feedIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setSummary(null)
    setSummaryError('')
    const days = Number.parseInt(timeRange, 10)
    async function loadSummary() {
      try {
        const response = await fetch('/api/admin/analytics?days=' + days, {
          cache: 'no-store',
          signal: controller.signal,
        })
        if (!response.ok) throw new Error('De cijfers konden niet worden geladen.')
        const data = await response.json() as BehaviorSummary
        if (!controller.signal.aborted) setSummary(data)
      } catch {
        if (!controller.signal.aborted) setSummaryError('De cijfers konden niet worden geladen. Probeer het opnieuw.')
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }
    void loadSummary()
    return () => controller.abort()
  }, [timeRange, refreshVersion])

  useEffect(() => {
    let active = true
    const now = new Date()
    const starts = [
      resolveDateWindow('today', now).currentStart,
      resolveDateWindow('7d', now).currentStart,
      resolveDateWindow('30d', now).currentStart,
    ]
    async function loadChatStats() {
      const results = await Promise.all(['chat_opened', 'chat_closed'].flatMap(event =>
        starts.map(start => supabase.from('analytics_events').select('id', { count: 'exact', head: true })
          .eq('event_name', event).gte('created_at', start.toISOString()).lte('created_at', now.toISOString())),
      ))
      if (!active || results.some(result => result.error)) return
      const [opens_today, opens_7d, opens_30d, closes_today, closes_7d, closes_30d] = results.map(result => result.count ?? 0)
      setChatStats({ opens_today, opens_7d, opens_30d, closes_today, closes_7d, closes_30d })
    }
    void loadChatStats()
    return () => { active = false }
  }, [supabase])

  // Poll only the lightweight "recent events" query — no need to re-run the
  // expensive funnel / performance RPCs every 15 seconds.
  const refreshFeed = async () => {
    if (feedInFlight.current || document.visibilityState === 'hidden' || Date.now() < nextFeedAttempt.current) return
    feedInFlight.current = true
    setFeedRefreshing(true)
    try {
      // Het filter gaat MEE in de query. Hiervoor werden de laatste 50
      // gebeurtenissen opgehaald en daarna pas gefilterd, dus wie op
      // add_to_cart filterde kreeg alleen de mandjes die tussen die 50 zaten.
      // Sinds er ook paginaweergaven worden gemeten, is dat de meest
      // voorkomende gebeurtenis en bleef er van de rest niets over.
      let query = supabase
        .from('analytics_events')
        .select('id, created_at, event_name, event_properties, device_type, country_code')
        .order('created_at', { ascending: false })
        .limit(FEED_LIMIT)
      if (eventFilter !== 'all') query = query.eq('event_name', eventFilter)
      const { data: events, error: eventsError } = await query.abortSignal(AbortSignal.timeout(8000))
      if (eventsError) {
        throw eventsError
      } else {
        feedFailures.current = 0
        nextFeedAttempt.current = 0
        setRecentEvents(events || [])
        setFeedLastUpdate(new Date())
      }
    } catch (error) {
      feedFailures.current += 1
      nextFeedAttempt.current = Date.now() + Math.min(120000, FEED_REFRESH_MS * 2 ** feedFailures.current)
      console.error('Error refreshing feed:', error)
    } finally {
      feedInFlight.current = false
      setFeedRefreshing(false)
    }
  }

  useEffect(() => {
    refreshFeed()
    feedIntervalRef.current = setInterval(refreshFeed, FEED_REFRESH_MS)
    return () => {
      if (feedIntervalRef.current) clearInterval(feedIntervalRef.current)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventFilter])

  // De query levert al precies wat gevraagd is.
  const filteredEvents = recentEvents

  const productPerformance = summary?.behaviorProducts ?? []
  const measured = summary?.funnel?.total
  const conversionFunnel = measured ? [
    { label: 'Gemeten sessies', count: measured.sessions },
    { label: 'Product bekeken', count: measured.viewed },
    { label: 'In winkelmand', count: measured.added },
    { label: 'Checkout gestart', count: measured.checkout },
    { label: 'Gekoppeld aan aankoop', count: measured.paid },
  ] : []

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-brand-primary mx-auto mb-4"></div>
          <p className="text-gray-600">Winkelgedrag laden...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <div className="bg-white border-b-2 border-gray-200 sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
          <div className="flex items-center justify-between flex-wrap gap-4">
            <div className="flex items-center gap-4">
              <Link
                href="/admin"
                className="p-2 hover:bg-gray-100 transition-colors border-2 border-gray-300"
              >
                <ArrowLeft size={20} />
              </Link>
              <div>
                <h1 className="text-xl md:text-2xl lg:text-3xl font-display font-bold flex items-center gap-2 md:gap-3">
                  <MousePointer size={24} className="text-brand-primary md:w-8 md:h-8" />
                  <span className="hidden sm:inline">Winkelgedrag Analytics</span>
                  <span className="sm:hidden">Winkelgedrag</span>
                </h1>
                <p className="text-xs md:text-sm text-gray-600 mt-1">Gemeten sessies, betaalde bestellingen en netto-ontvangsten.</p>
              </div>
            </div>
            
            {/* Time Range Selector - Mobile Optimized */}
            <div className="flex gap-2 w-full md:w-auto">
              {(['7d', '30d', '90d'] as const).map((range) => (
                <button
                  key={range}
                  onClick={() => setTimeRange(range)}
                  className={`flex-1 md:flex-none px-3 md:px-4 py-2 text-xs md:text-sm font-bold border-2 transition-all ${
                    timeRange === range
                      ? 'bg-brand-primary text-white border-brand-primary'
                      : 'bg-white text-gray-700 border-gray-300 hover:border-brand-primary'
                  }`}
                >
                  <span className="md:hidden">{range}</span>
                  <span className="hidden md:inline">{range === '7d' ? '7 dagen' : range === '30d' ? '30 dagen' : '90 dagen'}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 md:py-8 space-y-6">
        {/* Live Event Feed — bovenaan */}
        <div className="bg-white border-2 border-gray-200 p-6">
          <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-3 mb-4">
            <div>
              <h2 className="text-xl font-bold">Live Event Feed</h2>
              <p className="text-xs text-gray-500 mt-1">
                Laatste {FEED_LIMIT} events · ververst elke {Math.round(FEED_REFRESH_MS / 1000)}s
                {feedLastUpdate ? ` · laatst ${feedLastUpdate.toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}` : ''}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={eventFilter}
                onChange={(e) => setEventFilter(e.target.value)}
                className="text-xs md:text-sm px-3 py-2 border-2 border-gray-300 bg-white font-semibold focus:border-brand-primary focus:outline-none"
                aria-label="Filter op event-type"
              >
                {EVENT_FILTERS.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
              <button
                onClick={refreshFeed}
                disabled={feedRefreshing}
                className="flex items-center gap-2 px-3 py-2 text-xs md:text-sm font-bold border-2 border-gray-300 hover:border-brand-primary hover:text-brand-primary transition-colors disabled:opacity-50"
                aria-label="Ververs feed"
              >
                <RefreshCw size={14} className={feedRefreshing ? 'animate-spin' : ''} />
                Ververs
              </button>
            </div>
          </div>

          {filteredEvents && filteredEvents.length > 0 ? (
            <div className="space-y-2 max-h-[30rem] overflow-y-auto">
              <div className="hidden md:flex items-center gap-3 px-3 py-2 text-[10px] font-bold uppercase tracking-wide text-gray-500 border-b border-gray-200 sticky top-0 bg-white z-10">
                <div className="w-32 shrink-0">Tijd</div>
                <div className="w-40 shrink-0">Event</div>
                <div className="flex-1 min-w-[120px]">Detail</div>
                <div className="w-44 shrink-0 flex items-center gap-1">
                  <MapPin size={12} aria-hidden />
                  Land
                </div>
                <div className="w-20 shrink-0">Device</div>
              </div>
              {filteredEvents.map((event) => (
                <div
                  key={event.id}
                  className="flex flex-col md:flex-row md:items-center gap-2 md:gap-3 p-3 bg-gray-50 border border-gray-200 text-xs"
                >
                  <div className="w-full md:w-32 font-mono text-gray-500 shrink-0">
                    {new Date(event.created_at).toLocaleString('nl-NL', {
                      day: '2-digit',
                      month: '2-digit',
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })}
                  </div>
                  <div className="w-full md:w-40 font-bold text-brand-primary shrink-0 break-words">
                    {event.event_name}
                  </div>
                  <div className="flex-1 text-gray-600 min-w-0 break-words md:truncate" title={formatEventDetail(event)}>
                    {formatEventDetail(event)}
                  </div>
                  <div
                    className="w-full md:w-44 text-gray-700 shrink-0 text-[11px] leading-snug"
                    title={event.country_code || undefined}
                  >
                    {countryLabel(event.country_code)}
                  </div>
                  <div className="w-full md:w-20 text-gray-500 shrink-0">{event.device_type || 'unknown'}</div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-gray-500 text-sm">
              {recentEvents.length === 0
                ? 'Nog geen events getrackt. Start met shoppen om data te zien!'
                : `Geen events van type "${eventFilter}" in de laatste ${FEED_LIMIT}.`}
            </p>
          )}
        </div>

        {/* Quick Actions - PostHog Links */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <a
            href="https://eu.posthog.com"
            target="_blank"
            rel="noopener noreferrer"
            className="bg-white border-2 border-gray-200 p-6 hover:border-brand-primary hover:shadow-lg transition-all group"
          >
            <div className="flex items-center gap-3 mb-3">
              <Play size={24} className="text-brand-primary" />
              <h3 className="text-lg font-bold">Session Recordings</h3>
            </div>
            <p className="text-sm text-gray-600">Bekijk hoe klanten de site gebruiken</p>
            <p className="text-xs text-gray-500 mt-2">→ Opens in PostHog</p>
          </a>

          <a
            href="https://eu.posthog.com"
            target="_blank"
            rel="noopener noreferrer"
            className="bg-white border-2 border-gray-200 p-6 hover:border-brand-primary hover:shadow-lg transition-all group"
          >
            <div className="flex items-center gap-3 mb-3">
              <MousePointer size={24} className="text-brand-primary" />
              <h3 className="text-lg font-bold">Heatmaps</h3>
            </div>
            <p className="text-sm text-gray-600">Zie waar klanten klikken en scrollen</p>
            <p className="text-xs text-gray-500 mt-2">→ Opens in PostHog</p>
          </a>

          <Link
            href="/admin/analytics"
            className="bg-white border-2 border-gray-200 p-6 hover:border-brand-primary hover:shadow-lg transition-all group"
          >
            <div className="flex items-center gap-3 mb-3">
              <TrendingUp size={24} className="text-brand-primary" />
              <h3 className="text-lg font-bold">Conversie Analytics</h3>
            </div>
            <p className="text-sm text-gray-600">Bekijk conversie funnel en omzet</p>
            <p className="text-xs text-gray-500 mt-2">→ Bestaande analytics</p>
          </Link>
        </div>

        {summaryError && (
          <div className="border border-red-300 bg-red-50 p-4 text-red-900" role="alert">
            <p>{summaryError}</p>
            <button type="button" className="mt-2 font-semibold underline" onClick={() => setRefreshVersion(value => value + 1)}>
              Ververs de cijfers
            </button>
          </div>
        )}
        {summary && (
          <section aria-labelledby="paid-orders-title" className="border-2 border-gray-200 bg-white p-4 md:p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 id="paid-orders-title" className="text-xl font-bold">Betaalde bestellingen</h2>
                <p className="mt-1 text-sm text-gray-600">Shopify en MOSE samen, op besteldatum. Netto na bevestigde terugbetalingen.</p>
              </div>
              <button type="button" className="text-sm font-semibold underline" onClick={() => setRefreshVersion(value => value + 1)}>Ververs de cijfers</button>
            </div>
            <p className="my-4 text-2xl font-bold">{summary.stats.paidOrdersCount} · {formatBedrag(summary.stats.totalRevenue)}</p>
            {summary.recentPaidOrders.length > 0 && (
              <ul className="divide-y divide-gray-200 border-t">
                {summary.recentPaidOrders.map(order => (
                  <li key={order.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                    <Link href={order.url} className="font-semibold underline">{order.reference}</Link>
                    <time dateTime={order.date}>{new Date(order.date).toLocaleString('nl-NL', { timeZone: 'Europe/Amsterdam', dateStyle: 'short', timeStyle: 'short' })}</time>
                    <span>{formatBedrag(order.revenue)}{order.status === 'refunded' ? ' · terugbetaald' : order.status === 'partially_refunded' ? ' · deels terugbetaald' : ''}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {summary && !measured && (
          <p role="status" className="border border-amber-300 bg-amber-50 p-4 text-sm">
            De sessiecijfers zijn tijdelijk onbeschikbaar. De ordercijfers hierboven zijn wel geladen.
          </p>
        )}
        {measured && (
          <section aria-labelledby="funnel-title" className="bg-white border-2 border-gray-200 p-6 md:p-8">
            <h2 id="funnel-title" className="text-2xl font-display font-bold">Winkelgedrag per sessie</h2>
            <p className="mt-2 mb-6 text-sm text-gray-600">Een sessie telt per stap één keer mee. Aankopen tellen hier mee als de sessie aan een betaalde bestelling gekoppeld is.</p>
            <div className="space-y-4">
              {conversionFunnel.map(step => {
                const percent = measured.sessions ? step.count * 100 / measured.sessions : 0
                return (
                  <div key={step.label} className="flex flex-col gap-2 md:flex-row md:items-center md:gap-4">
                    <span className="text-sm font-semibold md:w-48">{step.label}</span>
                    <div className="relative flex h-10 flex-1 items-center overflow-hidden border border-gray-300 bg-gray-100">
                      <div aria-hidden="true" className="absolute inset-y-0 left-0 bg-brand-primary/25" style={{ width: percent + '%' }} />
                      <span className="relative px-3 text-sm font-bold">{step.count} ({percent.toFixed(1)}%)</span>
                    </div>
                  </div>
                )
              })}
            </div>
          </section>
        )}

        {/* Product Performance Table - Mobile Optimized with Cards */}
        <div className="bg-white border-2 border-gray-200 p-4 md:p-6 lg:p-8">
          <h2 className="text-xl md:text-2xl lg:text-3xl font-display font-bold mb-4 md:mb-6 flex items-center gap-2 md:gap-3">
            <Package size={24} className="text-brand-primary md:w-7 md:h-7" />
            Prestaties per product
          </h2>
          <p className="mb-4 text-sm text-gray-600">Bekeken en in winkelmand zijn unieke sessies. De percentages gebruiken de gemeten sessies per product. Verkochte stuks komen uit de betaalde orderregels.</p>
          
          {productPerformance && productPerformance.length > 0 ? (
            <>
              {/* Desktop: Table view */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full border-2 border-gray-200">
                  <thead className="bg-gray-100">
                    <tr>
                      <th className="px-4 py-3 text-left text-xs font-bold uppercase border-b-2 border-gray-200">Product</th>
                      <th className="px-4 py-3 text-right text-xs font-bold uppercase border-b-2 border-gray-200">Bekeken</th>
                      <th className="px-4 py-3 text-right text-xs font-bold uppercase border-b-2 border-gray-200">In winkelmand</th>
                      <th className="px-4 py-3 text-right text-xs font-bold uppercase border-b-2 border-gray-200">Mandpercentage</th>
                      <th className="px-4 py-3 text-right text-xs font-bold uppercase border-b-2 border-gray-200">Verkochte stuks</th>
                      <th className="px-4 py-3 text-right text-xs font-bold uppercase border-b-2 border-gray-200">Gemeten aankooppercentage</th>
                    </tr>
                  </thead>
                  <tbody>
                    {productPerformance.map((product, index) => (
                      <tr key={product.product_id} className={index % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                        <td className="px-4 py-3 text-sm font-semibold border-b border-gray-200">{product.product_name}</td>
                        <td className="px-4 py-3 text-sm text-right border-b border-gray-200">
                          <Eye size={14} className="inline mr-1" />
                          {displayCount(product.views)}
                        </td>
                        <td className="px-4 py-3 text-sm text-right border-b border-gray-200">
                          <ShoppingCart size={14} className="inline mr-1" />
                          {displayCount(product.add_to_carts)}
                        </td>
                        <td className="px-4 py-3 text-sm text-right border-b border-gray-200">
                          <span className={`font-bold ${Number(product.add_to_cart_rate) > 10 ? 'text-green-600' : Number(product.add_to_cart_rate) > 5 ? 'text-yellow-600' : 'text-red-600'}`}>
                            {displayPercent(product.add_to_cart_rate)}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-sm text-right border-b border-gray-200">{String(product.purchases)}</td>
                        <td className="px-4 py-3 text-sm text-right border-b border-gray-200">
                          <span className={`font-bold ${Number(product.purchase_rate) > 2 ? 'text-green-600' : Number(product.purchase_rate) > 1 ? 'text-yellow-600' : 'text-red-600'}`}>
                            {displayPercent(product.purchase_rate)}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile: Card view */}
              <div className="md:hidden space-y-3">
                {productPerformance.map((product, index) => (
                  <div key={product.product_id} className="border-2 border-gray-200 p-4 bg-gray-50">
                    <div className="font-bold text-sm mb-3 text-gray-900">{product.product_name}</div>
                    <div className="grid grid-cols-2 gap-3 text-xs">
                      <div>
                        <div className="text-gray-500 uppercase font-semibold mb-1">Bekeken</div>
                        <div className="font-bold text-gray-900">
                          <Eye size={12} className="inline mr-1" />
                          {displayCount(product.views)}
                        </div>
                      </div>
                      <div>
                        <div className="text-gray-500 uppercase font-semibold mb-1">Mandpercentage</div>
                        <div className={`font-bold ${Number(product.add_to_cart_rate) > 10 ? 'text-green-600' : Number(product.add_to_cart_rate) > 5 ? 'text-yellow-600' : 'text-red-600'}`}>
                          {displayPercent(product.add_to_cart_rate)}
                        </div>
                      </div>
                      <div>
                        <div className="text-gray-500 uppercase font-semibold mb-1">In winkelmand</div>
                        <div className="font-bold text-gray-900">
                          <ShoppingCart size={12} className="inline mr-1" />
                          {displayCount(product.add_to_carts)}
                        </div>
                      </div>
                      <div>
                        <div className="text-gray-500 uppercase font-semibold mb-1">Gemeten aankooppercentage</div>
                        <div className={`font-bold ${Number(product.purchase_rate) > 2 ? 'text-green-600' : Number(product.purchase_rate) > 1 ? 'text-yellow-600' : 'text-red-600'}`}>
                          {displayPercent(product.purchase_rate)}
                        </div>
                      </div>
                      <div>
                        <div className="text-gray-500 uppercase font-semibold mb-1">Verkochte stuks</div>
                        <div className="font-bold text-gray-900">{String(product.purchases)}</div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <p className="text-gray-500 text-sm">Geen productgegevens in deze periode.</p>
          )}
        </div>

        {/* Chat Statistics */}
        {chatStats && (
          <div className="bg-white border-2 border-gray-200 p-6">
            <h2 className="text-xl md:text-2xl font-display font-bold mb-4 flex items-center gap-2">
              <MessageCircle className="w-6 h-6 text-brand-primary" />
              Chat Statistieken
            </h2>
            <div className="grid md:grid-cols-2 gap-4">
              <div className="bg-gray-50 border-2 border-gray-200 p-4">
                <h3 className="font-bold text-sm text-gray-600 mb-3 uppercase tracking-wider">Chat Geopend</h3>
                <div className="space-y-2">
                  <div className="flex justify-between items-center">
                    <span className="text-sm text-gray-600">Vandaag:</span>
                    <span className="font-bold text-lg">{chatStats.opens_today}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-sm text-gray-600">Laatste 7 dagen:</span>
                    <span className="font-bold text-lg">{chatStats.opens_7d}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-sm text-gray-600">Laatste 30 dagen:</span>
                    <span className="font-bold text-lg">{chatStats.opens_30d}</span>
                  </div>
                </div>
              </div>
              <div className="bg-gray-50 border-2 border-gray-200 p-4">
                <h3 className="font-bold text-sm text-gray-600 mb-3 uppercase tracking-wider">Chat Gesloten</h3>
                <div className="space-y-2">
                  <div className="flex justify-between items-center">
                    <span className="text-sm text-gray-600">Vandaag:</span>
                    <span className="font-bold text-lg">{chatStats.closes_today}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-sm text-gray-600">Laatste 7 dagen:</span>
                    <span className="font-bold text-lg">{chatStats.closes_7d}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-sm text-gray-600">Laatste 30 dagen:</span>
                    <span className="font-bold text-lg">{chatStats.closes_30d}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Setup Instructions (if no data) */}
        {summary && measured?.sessions === 0 && productPerformance.length === 0 && (
          <div className="bg-yellow-50 border-2 border-yellow-300 p-6">
            <h3 className="text-lg font-bold text-yellow-900 mb-3">Setup Vereist</h3>
            <p className="text-sm text-yellow-800 mb-4">
              Er is nog geen analytics data beschikbaar. Dit kan betekenen:
            </p>
            <ul className="list-disc list-inside text-sm text-yellow-800 space-y-2 mb-4">
              <li>De analytics_events tabel bestaat nog niet in Supabase (run de SQL migration)</li>
              <li>PostHog API key is nog niet ingesteld (voeg toe aan .env.local)</li>
              <li>Er zijn nog geen events getrackt (bezoek de webshop en test de tracking)</li>
            </ul>
            <div className="bg-yellow-100 border border-yellow-400 p-4 text-xs font-mono whitespace-pre-wrap">
              <strong>Stap 1: Run SQL Migration</strong>
              {'\n'}→ Ga naar Supabase Dashboard → SQL Editor
              {'\n'}→ Plak en run: /MOSE/add-analytics-events-table.sql
              {'\n\n'}
              <strong>Stap 2: PostHog Setup</strong>
              {'\n'}→ Create account op https://posthog.com
              {'\n'}→ Copy Project ID
              {'\n'}→ Add to .env.local: NEXT_PUBLIC_POSTHOG_KEY=phc_...
              {'\n\n'}
              <strong>Stap 3: Test Tracking</strong>
              {'\n'}→ Visit homepage
              {'\n'}→ View een product
              {'\n'}→ Add to cart
              {'\n'}→ Check console logs voor "✅ [Analytics]"
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

