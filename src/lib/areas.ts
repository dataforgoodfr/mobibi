import { readFile } from 'node:fs/promises'
import path from 'node:path'

type Ring = number[][]
type Feature = {
  properties: { id_circo: string; label: string }
  geometry:
    { type: 'Polygon'; coordinates: Ring[] } | { type: 'MultiPolygon'; coordinates: Ring[][] }
}

export type Area = { code: string; label: string }

// shortcut: v1 only knows the législative circonscriptions, from a snapshot
// that #6's `data/out/circos.geojson` replaces — swap the path here and in `next.config.ts`'s `outputFileTracingIncludes`.
const GEOJSON = path.join(process.cwd(), 'data/map_circo_full.geojson')

let circos: Promise<Feature[]> | undefined
const load = () =>
  (circos ??= readFile(GEOJSON, 'utf8')
    .then((raw) => JSON.parse(raw).features as Feature[])
    .catch((error) => {
      circos = undefined // a failed read must not stay cached until restart
      throw error
    }))

/** Even-odd ray casting over every ring at once, so holes need no special case. */
export const inside = (rings: Ring[], lon: number, lat: number): boolean => {
  let odd = false
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i]
      const [xj, yj] = ring[j]
      if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) odd = !odd
    }
  }
  return odd
}

/** `000001-01` → `fr-circo:01-01`, `00002A-01` → `fr-circo:2A-01`, `000971-01` → `fr-circo:971-01`. */
const circoCode = (idCirco: string) =>
  // The GeoJSON merges Saint-Barthélemy and Saint-Martin as `977978` ; their department is 977.
  `fr-circo:${idCirco.replace(/^0+(?=\w{2,3}-)/, '').replace('977978', '977')}`

/** Whether a lookup can ever return this code, so a typo is refused instead of never matching. */
export async function isAreaCode(code: string): Promise<boolean> {
  return (await load()).some(({ properties }) => circoCode(properties.id_circo) === code)
}

/** Every area containing the point. Empty at sea / outside the covered territory. */
export async function findAreas(lat: number, lon: number): Promise<Area[]> {
  const features = await load()
  return features
    .filter(({ geometry: g }) =>
      // A MultiPolygon's parts do not overlap, so even-odd holds over all their rings together.
      inside(g.type === 'Polygon' ? g.coordinates : g.coordinates.flat(), lon, lat),
    )
    .map(({ properties }) => ({ code: circoCode(properties.id_circo), label: properties.label }))
}
