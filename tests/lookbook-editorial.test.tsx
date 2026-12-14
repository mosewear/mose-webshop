import { describe, expect, it, vi } from 'vitest'
import { renderToString } from 'react-dom/server'
import { NextIntlClientProvider } from 'next-intl'
import LookbookEditorial from '@/app/[locale]/lookbook/LookbookEditorial'
import { LOOKBOOK_LOOKS, resolveLookbookLooks } from '@/lib/lookbook-looks'
import type { CatalogProduct } from '@/lib/catalog-filters'
vi.mock('@/hooks/useLiveAvailability', () => ({ useLiveAvailability: (p: unknown) => p }))
vi.mock('next/image', () => ({ default: ({ fill, priority, blurDataURL, placeholder, unoptimized, ...props }: Record<string, unknown>) => <img {...props} /> }))
vi.mock('@/i18n/routing', () => ({ Link: ({ children, ...props }: React.ComponentProps<'a'>) => <a {...props}>{children}</a> }))
const bySlug = new Map<string, CatalogProduct>()
for (const look of LOOKBOOK_LOOKS) for (const piece of look.products) {
 const existing = bySlug.get(piece.slug)
 if(existing) { existing.variants!.push({color:piece.color,size:'L',stock_quantity:2,is_available:true}); continue }
 bySlug.set(piece.slug,{id:piece.slug,slug:piece.slug,name:piece.slug,name_en:'EN '+piece.slug,base_price:79,sale_price:null,category_id:null,display_order:1,created_at:'2026-12-13',images:[{url:'/'+piece.slug+'.webp',color:piece.color,is_primary:true}],variants:[{color:piece.color,size:'L',stock_quantity:2,is_available:true}]})
}
const products=[...bySlug.values()]
describe('approved editorial lookbook', () => {
 it('resolves only complete published outfits in their approved colours', () => {
  expect(resolveLookbookLooks(products)).toHaveLength(6)
  expect(resolveLookbookLooks(products.slice(1))).toHaveLength(4)
  expect(resolveLookbookLooks(products.map((p,i)=>i===0?{...p,status:'draft'}:p))).toHaveLength(4)
  expect(resolveLookbookLooks(products.map((p,i)=>i===0?{...p,variants:[{color:'Green'}]}:p))).toHaveLength(5)
 })
 it.each(['nl','en'] as const)('renders six uniform looks and colour-specific links in %s', locale => {
  const html=renderToString(<NextIntlClientProvider locale={locale} messages={{}}><LookbookEditorial products={products} locale={locale} /></NextIntlClientProvider>)
  const doc=new DOMParser().parseFromString(html,'text/html')
  expect(doc.querySelectorAll('h1')).toHaveLength(1)
  expect(doc.querySelectorAll('section')).toHaveLength(6)
  expect(doc.querySelectorAll('section img')).toHaveLength(12)
  expect(doc.querySelectorAll('nav a')).toHaveLength(6)
  expect(doc.querySelector('section a')?.getAttribute('href')).toContain('color=Groen')
  expect(html).not.toContain('giftcard')
  expect(html).toContain('/photoshoot/mose-lookbook-sweaters.webp')
  expect(html).not.toContain('/photoshoot/mose-hoodies-desktop.webp')
  expect(html).toContain(locale==='en'?'Groningen character. Every day.':'Gronings karakter. Elke dag.')
  if(locale==='en')expect(html).not.toContain('Een boxy hoodie')
 })
})
