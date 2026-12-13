/** Editorial selection, not a bestseller claim. Unknown styles retain admin order. */
export const shopFeaturedSlugs = [
  'mose-essential-hoodie',
  'mose-classic-sweater',
  'mose-tee',
  'barrel-pants',
  'tree-camo-barrel-pants',
  'vintage-barrel-jeans',
  'washed-barrel-jeans',
  'sunfade-barrel-jeans',
  'distressed-barrel-jeans',
] as const

/** These four verified training designs form a collection across product categories. */
export const sportProductSlugs = new Set([
  'mose-training-tee',
  'mose-training-shorts',
  'mose-training-pants',
  'mose-quarter-zip',
])

export function shopFeaturedRank(slug: string) {
  const index = (shopFeaturedSlugs as readonly string[]).indexOf(slug)
  return index < 0 ? shopFeaturedSlugs.length : index
}

export const shopCategoryOrder = ['hoodies', 'sweaters', 't-shirts', 'broeken', 'cadeaubonnen']

/** Deliberate thumbnails, independent of the currently selected sort or inventory. */
export const shopCategoryImages: Record<string, string> = {
  hoodies: 'mose-essential-hoodie',
  't-shirts': 'mose-tee',
  broeken: 'vintage-barrel-jeans',
  sweaters: 'mose-classic-sweater',
}
