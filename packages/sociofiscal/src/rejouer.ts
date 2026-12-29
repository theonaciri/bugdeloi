/** Rejoue le foyer témoin d'une enquête : `bun packages/sociofiscal/src/rejouer.ts <slug>`. */
import { comparerTransition } from './engine.ts'
import { ENQUETES, trouverEnquete } from './enquetes.ts'

const enquete = trouverEnquete(process.argv[2] ?? '')
if (!enquete?.foyerTemoin) {
  const possibles = ENQUETES.filter((e) => e.foyerTemoin).map((e) => e.slug)
  console.error(`Enquête attendue : ${possibles.join(', ')}`)
  process.exit(1)
}
const { situation, deltaEuros, libelle } = enquete.foyerTemoin
const t = comparerTransition(situation, deltaEuros)
const sansTrace = ({ trace: _, ...montants }: typeof t.avant) => montants
console.log(
  JSON.stringify(
    {
      foyer: libelle,
      revenu: situation.revenuNetImposableEuros,
      deltaEuros,
      avant: sansTrace(t.avant),
      apres: sansTrace(t.apres),
      ecarts: t.ecarts,
      etapesBasculees: t.etapesBasculees.map((e) => `${e.id} : ${e.changement}`),
    },
    null,
    2,
  ),
)
