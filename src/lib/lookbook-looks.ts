import { colorKey, type CatalogProduct } from './catalog-filters'

/** Approved editorial pairings. Product facts, price and photography remain catalogue-owned. */
export const LOOKBOOK_LOOKS = [
  {
    "id": "hoodie-denim",
    "nav": {
      "nl": "Hoodie & denim",
      "en": "Hoodie & denim"
    },
    "title": {
      "nl": "Gronings karakter. Elke dag.",
      "en": "Groningen character. Every day."
    },
    "caption": {
      "nl": "Je favoriete hoodie, maar dan van MOSE. Groen boven licht denim: ontspannen, stevig en helemaal jezelf.",
      "en": "Your go-to hoodie, the MOSE way. Olive over light denim: easy, substantial and entirely your own."
    },
    "products": [
      {
        "slug": "mose-essential-hoodie",
        "color": "Groen"
      },
      {
        "slug": "vintage-barrel-jeans",
        "color": "Jeans Blue"
      }
    ]
  },
  {
    "id": "sweater-denim",
    "nav": {
      "nl": "Sweater & denim",
      "en": "Sweater & denim"
    },
    "title": {
      "nl": "Rustig sterk.",
      "en": "Quiet confidence."
    },
    "caption": {
      "nl": "Off White, een subtiel MOSE-logo en een jeans met karakter. Een vaste basis waar je elke dag op terugvalt.",
      "en": "Off White, a subtle MOSE logo and denim with character. The kind of combination you keep coming back to."
    },
    "products": [
      {
        "slug": "mose-classic-sweater",
        "color": "Off White"
      },
      {
        "slug": "washed-barrel-jeans",
        "color": "Jeans Blue"
      }
    ]
  },
  {
    "id": "tee-barrel",
    "nav": {
      "nl": "Tee & barrel",
      "en": "Tee & barrel"
    },
    "title": {
      "nl": "Gewoon een goede tee.",
      "en": "Just a good tee."
    },
    "caption": {
      "nl": "Zwarte tee. Zwarte Barrel Pants. Het verschil zit in de stof, de vorm en hoe jij het draagt.",
      "en": "Black tee. Black Barrel Pants. It comes down to the fabric, the shape and how you wear it."
    },
    "products": [
      {
        "slug": "mose-tee",
        "color": "Zwart"
      },
      {
        "slug": "barrel-pants",
        "color": "Black"
      }
    ]
  },
  {
    "id": "hoodie-camo",
    "nav": {
      "nl": "Hoodie & camo",
      "en": "Hoodie & camo"
    },
    "title": {
      "nl": "Laat de broek spreken.",
      "en": "Let the trousers speak."
    },
    "caption": {
      "nl": "De bruine Essential Hoodie houdt het rustig. De Tree Camo Barrel Pants doet de rest.",
      "en": "The brown Essential Hoodie keeps things grounded. Tree Camo Barrel Pants do the rest."
    },
    "products": [
      {
        "slug": "mose-essential-hoodie",
        "color": "Bruin"
      },
      {
        "slug": "tree-camo-barrel-pants",
        "color": "Brown Tree Camo"
      }
    ]
  },
  {
    "id": "tee-sunfade",
    "nav": {
      "nl": "Tee & sunfade",
      "en": "Tee & sunfade"
    },
    "title": {
      "nl": "Lichte tinten. Eigen stijl.",
      "en": "Light shades. Your own style."
    },
    "caption": {
      "nl": "Beige jersey en lichtblauw denim. Draag de tee los en geef die barrel fit de ruimte.",
      "en": "Beige jersey and light blue denim. Leave the tee untucked and give that barrel fit some room."
    },
    "products": [
      {
        "slug": "mose-tee",
        "color": "Beige"
      },
      {
        "slug": "sunfade-barrel-jeans",
        "color": "Light Blue"
      }
    ]
  },
  {
    "id": "sweater-distressed",
    "nav": {
      "nl": "Sweater & distressed",
      "en": "Sweater & distressed"
    },
    "title": {
      "nl": "Strak boven. Rauw eronder.",
      "en": "Clean up top. Raw below."
    },
    "caption": {
      "nl": "Een zwarte Classic Sweater tegenover denim met slijtagedetails. Precies genoeg contrast.",
      "en": "A black Classic Sweater against denim with distressed details. Just enough contrast."
    },
    "products": [
      {
        "slug": "mose-classic-sweater",
        "color": "Zwart"
      },
      {
        "slug": "distressed-barrel-jeans",
        "color": "Blue"
      }
    ]
  }
] as const

export function resolveLookbookLooks(products: Array<CatalogProduct & { is_active?: boolean; status?: string | null }>) {
  const published = new Map(products.filter(p => p.is_active !== false && (!p.status || p.status === 'active') && !p.is_gift_card).map(p => [p.slug, p]))
  return LOOKBOOK_LOOKS.flatMap(look => {
    const pieces = look.products.map(selection => {
      const product = published.get(selection.slug)
      if (!product) return null
      const color = product.variants?.find(v => colorKey(v.color ?? '') === colorKey(selection.color))?.color
      // Do not silently substitute a different garment or colour in an approved outfit.
      return color ? { product, color } : null
    })
    if (pieces.some(p => !p)) return []
    return [{ ...look, pieces: pieces.filter((p): p is NonNullable<typeof p> => p !== null) }]
  })
}
