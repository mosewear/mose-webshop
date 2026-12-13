import { describe, expect, it } from 'vitest'
import { promotesRetiredProduct } from '@/lib/instagram/assortment'

describe('Instagram website assortment curation', () => {
  it('rejects retired promotions even with styled Unicode captions or mixed outfits', () => {
    for (const caption of ['𝗪𝗔𝗙𝗙𝗟𝗘 𝗧𝗘𝗘.', 'Vintage Barrel Jeans with a Raglan Longsleeve', 'THE FLEECE ZIP HOODIE', 'Quarter-Zip weather', 'Barrel Sweatpants']) {
      expect(promotesRetiredProduct(caption)).toBe(true)
    }
  })
  it('keeps the original fleece hoodie and approved denim promotions', () => {
    for (const caption of ['Bruine MOSE fleece hoodie 300 GSM.', 'Essential Hoodie in groen', 'Classic Sweater', 'Sunfade Barrel Jeans', 'MOSE Tee']) {
      expect(promotesRetiredProduct(caption)).toBe(false)
    }
  })
})
