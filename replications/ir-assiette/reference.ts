// Euros, calcul interne en dixièmes. Versions LEGI et alinéas dans README.md.
export type Personne = { s: number; p: number; f?: number }
export type Foyer = { adultes: Personne[]; enfant?: Personne; ages: number; entier: number; moitie: number }
export const personnes = (x: Foyer) => (x.enfant ? [...x.adultes, x.enfant] : x.adultes)
export function reference(x: Foyer) {
  return calcul(x, {})
}

// Hypothèses diagnostiques uniquement, jamais appliquées dans reference().
export function calcul(
  x: Foyer,
  {
    arrondi,
    favorable,
    impute,
  }: {
    arrondi?: boolean
    favorable?: boolean
    impute?: boolean
  },
) {
  const euro = (d: number) => (arrondi ? 10 * Math.round(d / 10) : d)
  let sal = 0,
    pen = 0,
    ab = 0
  for (const { s, p, f } of personnes(x)) {
    // CGI 83, 3°
    const forfait = Math.min(10 * s, 145550, Math.max(5090, euro(s)))
    sal += 10 * s - (f === undefined ? forfait : Math.max(f * 10, favorable ? forfait : 0))
    // CGI 158, 5 a
    pen += 10 * p
    ab += Math.min(10 * p, Math.max(4540, euro(p)))
  }
  pen -= Math.min(ab, 44390)
  const net = sal + pen
  // CGI 157 bis, al. 1 à 4
  const age = Math.min(impute ? net : Infinity, x.ages * (net <= 176700 ? 28220 : net <= 284300 ? 14110 : 0))
  // CGI 196 B, phrases 2 et 3
  const ratt = Math.min(impute ? net - age : Infinity, euro(68550 * x.entier + 34275 * x.moitie))
  return [sal, pen, net, ratt, age, Math.max(0, net - age - ratt)].map((v) => v / 10)
}
export const personne = (s = 0, p = 0, f?: number) => ({ s, p, f })
export const foyer = (a: Personne, b?: Personne): Foyer => ({
  adultes: b ? [a, b] : [a],
  ages: 0,
  entier: 0,
  moitie: 0,
})
export function generate() {
  const rows: Foyer[] = [foyer(personne())]
  for (const d of [-1, 0, 1]) {
    for (const t of [509, 5090, 145550]) rows.push(foyer(personne(t + d)))
    for (const t of [454, 4540, 44390]) rows.push(foyer(personne(0, t + d)))
    rows.push(foyer(personne(0, 22000), personne(0, 22390 + d)))
    for (const t of [17670, 28430])
      for (const ages of [1, 2]) {
        const a = personne(t + d + 5000, 0, 5000)
        rows.push({ ...foyer(a, ages === 2 ? personne() : undefined), ages, entier: 2 })
      }
    rows.push(foyer(personne(10000, 0, 1000 + d)))
    rows.push({ ...foyer(personne(18710 + d, 0, 5000)), entier: 2 })
  }
  let seed = 20251223
  const pick = (n: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return Math.floor((seed * n) / 2 ** 32)
  }
  function draw() {
    const s = pick(4) ? pick(pick(2) ? 200001 : 30001) : 0
    return personne(
      s,
      pick(3) ? pick(pick(2) ? 60001 : 10001) : 0,
      s && pick(4) === 0 ? 1 + pick(s) : undefined,
    )
  }
  const seen = new Set(rows.map((x) => JSON.stringify(x)))
  while (rows.length < 10240) {
    const x = foyer(draw(), pick(2) ? draw() : undefined)
    x.ages = pick(x.adultes.length + 1)
    switch (pick(6)) {
      case 0:
        x.entier = 2
        break
      case 1:
        x.entier = x.moitie = 1
        break
      case 2:
        x.enfant = draw()
        break
    }
    const key = JSON.stringify(x)
    if (seen.has(key)) continue
    seen.add(key)
    rows.push(x)
  }
  return rows
}
