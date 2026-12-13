import { describe, expect, it } from 'vitest'
import { renderToString } from 'react-dom/server'
import { NextIntlClientProvider } from 'next-intl'
import messages from '../messages/nl.json'
import englishMessages from '../messages/en.json'
import PdpTrustStrip from '@/components/product/PdpTrustStrip'
import PdpFaq from '@/components/product/PdpFaq'

function render(supplierFulfilled: boolean) {
  return renderToString(<NextIntlClientProvider locale="nl" messages={messages}>
    <PdpTrustStrip supplierFulfilled={supplierFulfilled} freeShippingThreshold={150} shippingCost={6.95} signatureSpecs="regular fit" />
    <PdpFaq supplierFulfilled={supplierFulfilled} freeShippingThreshold={150} shippingCost={6.95} returnDays={30} locale="nl" />
  </NextIntlClientProvider>)
}
describe('supplier fulfilment promises', () => {
  it.each(['nl', 'en'] as const)('keeps product reassurance and FAQs free of delivery-day promises in %s', (locale) => {
    for (const supplierFulfilled of [false, true]) {
      const html = renderToString(<NextIntlClientProvider locale={locale} messages={locale === 'nl' ? messages : englishMessages}>
        <PdpTrustStrip supplierFulfilled={supplierFulfilled} freeShippingThreshold={55} shippingCost={6.95} />
        <PdpFaq supplierFulfilled={supplierFulfilled} freeShippingThreshold={55} shippingCost={6.95} returnDays={30} locale={locale} />
      </NextIntlClientProvider>)
      expect(html).not.toMatch(/op bestelling|made.to.order|morgen|tomorrow|next business day|\d+[–-]\d+ (?:werkdagen|business days)/i)
    }
  })
  it('keeps supplier and internal production details private', () => {
    const html = render(true)
    expect(html).not.toMatch(/Tapstitch|productiepartner|production partner|fulfilled by/i)
    expect(html).toContain('Bezorgopties en verzendkosten staan bij het afrekenen')
    expect(html).toContain('dit specifieke model')
    expect(html).not.toMatch(/overmorgen|DHL|fabrieksgarantie|Made in Groningen|MADE IN GRONINGEN/)
    expect(html).not.toContain('Gratis bezorging vanaf')
  })
  it('keeps brand reassurance free of manufacturing and supplier-tier claims', () => {
    const html = render(false)
    expect(html).toContain('regular fit')
    expect(html).not.toMatch(/MOSE SELECT|Selected for MOSE|Geselecteerd voor MOSE|Tapstitch/i)
    expect(html).not.toMatch(/Made in Groningen|MADE IN GRONINGEN/)
  })
})
