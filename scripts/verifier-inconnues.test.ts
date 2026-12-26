import { expect, test } from 'bun:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { verifier } from './verifier-inconnues.ts'

// Essai local explicite, sans branchement du détecteur à la CI.
test.skipIf(!process.env.BDL_TEST_INCONNUES)(
  'exclut la valeur refusée, et conserve les sorties distinctes',
  async () => {
    const dir = await mkdtemp(join(tmpdir(), 'sonde-'))
    const fichier = join(dir, 'essai.catala_fr')
    try {
      const source = [
        '```catala',
        `déclaration énumération Issue:
  -- Oui
  -- NonApplicable
  -- DonnéeManquante

déclaration champ d'application Cas:
  entrée x contenu optionnel de booléen
  résultat réponse contenu Issue

champ d'application Cas:
  définition réponse égal à
    selon x sous forme
    -- Présent contenu b : si b alors Oui sinon NonApplicable
    -- Absent : DonnéeManquante

#[test]
déclaration champ d'application TestCas:
  cas champ d'application Cas

champ d'application TestCas:
  définition cas.x égal à Présent contenu vrai
  assertion cas.réponse = Oui`,
        '```',
      ].join('\n')
      await Bun.write(fichier, source)
      expect(await verifier(fichier)).toContain('0 alertes')
      await Bun.write(
        fichier,
        source.replace('  définition réponse', '  assertion x != Présent contenu faux\n  définition réponse'),
      )
      expect(await verifier(fichier)).toContain('1 rejets, 0 à relire, 1 alertes')
      // La réponse commune est elle-même une abstention, au pluriel : rien n'est caché.
      await Bun.write(
        fichier,
        source
          .replaceAll('DonnéeManquante', 'DonnéesManquantes')
          .replace('sinon NonApplicable', 'sinon DonnéesManquantes')
          .replace('si b alors Oui', 'si non b alors DonnéesManquantes')
          .replace('assertion cas.réponse = Oui', 'assertion cas.réponse = DonnéesManquantes'),
      )
      expect(await verifier(fichier)).toContain('0 alertes')
      // L'issue est certaine, le montant ne l'est pas : la réponse entière reste inconnue, l'abstention est juste.
      await Bun.write(
        fichier,
        source
          .replace(
            'résultat réponse contenu Issue',
            'résultat réponse contenu Issue\n  résultat montant contenu entier',
          )
          .replace(
            '  définition réponse',
            '  définition montant égal à selon x sous forme -- Présent contenu b : (si b alors 1 sinon 2) -- Absent : 0\n\n  définition réponse',
          )
          .replace('sinon NonApplicable', 'sinon Oui'),
      )
      expect(await verifier(fichier)).toContain('1 à relire, 0 alertes')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  },
  60000,
)
