/** Keep automatic imports from reintroducing discontinued product promotions. */
export function promotesRetiredProduct(caption: string | null | undefined): boolean {
  const text = (caption ?? '').normalize('NFKC')
  return /raglan|midnight\s*bloom|boxy\s*(?:fleece|hoodie)|quarter[\s-]*zip|waffle\s*tee|heavy\s*tee|washed\s*longsleeve|denim\s*(?:zip|jacket)|fleece\s*(?:zip|shorts)|barrel\s*sweatpants|training\s*(?:tee|pants|shorts)|trainings/i.test(text)
}
