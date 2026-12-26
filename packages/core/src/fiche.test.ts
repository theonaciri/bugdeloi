import { expect, test } from 'bun:test'
import { sheetErrors } from '../../../scripts/check-sheets.ts'
import {
  type ArticleSource,
  autoritesDeTutelle,
  controler,
  decouper,
  enParties,
  estExclusion,
  lireFormulaire,
  modifier,
  nomVariable,
  numeroter,
  poseUneRegle,
  relever,
  rendre,
  sansInterface,
} from './fiche.ts'
import { CODES, normalizeLegalText, sha256Hex } from './legi.ts'

const html = `<p>La demande est présentée dans un délai de deux mois à compter de la notification. Passé ce délai, elle est irrecevable.</p>
<p>1° Le montant de l'aide est de 1 500 euros ;</p><p>2° Un décret du 3 mai 2020 précise les modalités.</p>`
const text = normalizeLegalText(html)
const source: ArticleSource = {
  legiarti: 'LEGIARTI000099990001',
  textId: CODES.CT.id,
  num: 'R5213-51',
  dateDebut: '2020-01-01',
  dateFin: null,
  html,
  text,
  sha256: sha256Hex(text),
  sections: ['Livre II', 'Section 1'],
  nota: null,
}
const segments = decouper(html)
const mesures = relever(segments)
const juste = {
  segments: [
    { id: 'A1.1', classe: 'calculable', raison: 'Fixe le délai de présentation de la demande.' },
    { id: 'A1.2', classe: 'Calculable', raison: 'Fixe la sanction du dépassement du délai.' },
    { id: 'A2', classe: 'calculable', raison: "Fixe le montant forfaitaire de l'aide." },
    { id: 'A3', classe: 'hors périmètre', raison: 'Renvoie à un décret, rien de calculable ici.' },
  ],
  mesures: [
    { id: 'M1', usage: 'délai', explication: 'Délai maximal entre notification et demande.' },
    { id: 'M2', usage: 'montant', explication: "Montant forfaitaire de l'aide." },
  ],
  entrees: [
    { nom: 'notification', type: 'fait_date', sens: 'Date de notification de la décision.' },
    { nom: 'demande', type: 'fait_date', sens: 'Date de présentation de la demande.' },
    { nom: 'complet', type: 'booléen', sens: 'Indique si le dossier est complet.' },
  ],
  resultats: [
    { nom: 'recevable', type: 'booléen', sens: 'Recevabilité de la demande au regard du délai.' },
    { nom: 'aide', type: 'argent', sens: "Montant de l'aide en euros." },
  ],
  regles: [
    {
      segments: ['A1.1', 'A1.2'],
      si: 'demande est au plus tard deux mois après notification',
      alors: 'recevable est vrai, sinon faux',
    },
    { segments: ['A2'], si: 'recevable est vrai et complet est vrai', alors: 'aide vaut 1 500 euros' },
  ],
  exemples: [
    {
      cas: 'courant',
      mesures: [],
      donnees: 'Notifié le 1er mars, demandé le 10 mars',
      resultat: 'recevable',
    },
    {
      cas: 'limite',
      mesures: ['M1'],
      donnees: 'Notifié le 1er mars, demandé le 1er mai',
      resultat: 'recevable',
    },
    {
      cas: 'inconnu',
      donnees: 'Notifié le 1er mars, date de demande inconnue',
      resultat: 'donnée manquante',
    },
    { cas: 'hors_champ', donnees: "Aucune notification n'a été faite", resultat: 'hors champ' },
  ],
}
const options = { pris: () => false, provenance: 'Fiche de test.' }
const codes = (form: unknown) => controler(lireFormulaire(form), segments, mesures).map((e) => e.code)

test('le classement nomme les appréciations reçues même sur un segment calculable', () => {
  const form = lireFormulaire({
    ...juste,
    entrees: [
      ...juste.entrees,
      { nom: 'appréciation_validité', type: 'booléen', sens: 'Validité de la demande.' },
    ],
  })
  const { path, content } = rendre(source, form, options)
  expect(content.split('## Classement des alinéas')[1]).toContain(
    'Les appréciations suivantes sont reçues en entrée : `appréciation_validité`',
  )
  expect(
    sheetErrors(path, content, { textSha256: source.sha256, dateDebut: source.dateDebut }, true),
  ).toEqual([])
})

test('découpe le texte et relève chaque mesure, sauf la date d’un texte cité', () => {
  expect(segments.map((s) => s.id)).toEqual(['A1.1', 'A1.2', 'A2', 'A3'])
  expect(mesures.map((m) => m.texte)).toEqual(['deux mois', '1 500 euros'])
})

test('une fiche acceptée passe le contrôle du dépôt, même avec des libellés approximatifs', () => {
  expect(codes(juste)).toEqual([])
  const fiche = rendre(source, lireFormulaire(juste), options)
  expect(fiche.interface).toBe('TravR5213_51@v1')
  expect(
    sheetErrors(fiche.path, fiche.content, { textSha256: source.sha256, dateDebut: source.dateDebut }, true),
  ).toEqual([])
  expect(fiche.content).toContain('-- FaitÀDateInconnue')
  expect(fiche.content).toContain('entrée complet contenu optionnel de booléen')
  expect(fiche.content).toContain('-- AideHorsChamp')
})

test('refuse l’oubli d’un segment, d’une mesure, d’une borne et une condition écartée', () => {
  expect(codes({ ...juste, segments: juste.segments.slice(1) })).toContain('SEGMENT_OUBLIE')
  expect(codes({ ...juste, mesures: juste.mesures.slice(1) })).toContain('MESURE_OUBLIEE')
  expect(codes({ ...juste, exemples: juste.exemples.filter((e) => e.cas !== 'limite') })).toContain(
    'BORNE_SANS_EXEMPLE',
  )
  const ecarte = juste.segments.map((s) => (s.id === 'A1.1' ? { ...s, classe: 'hors_perimetre' } : s))
  expect(codes({ ...juste, segments: ecarte })).toContain('REGLE_ECARTEE')
  expect(codes({ ...juste, segments: ecarte })).toContain('MESURE_INCOHERENTE')
  expect(
    codes({
      ...juste,
      entrees: [...juste.entrees, { nom: 'inutile', type: 'argent', sens: 'Jamais employée ici.' }],
    }),
  ).toContain('ENTREE_INUTILE')
  const cher = decouper("<p>L'aide est due si le revenu est inférieur à 1 500 euros.</p>")
  const [m] = relever(cher)
  expect(m).toMatchObject({ texte: '1 500 euros', borne: true })
  const seuil = (donnees: string) => ({
    ...juste,
    segments: [{ id: 'A1', classe: 'calculable', raison: 'Fixe le plafond de revenu.' }],
    mesures: [{ id: 'M1', usage: 'montant', explication: 'Plafond de revenu.' }],
    regles: juste.regles.map((r) => ({ ...r, segments: ['A1'] })),
    exemples: juste.exemples.map((e) => (e.cas === 'limite' ? { ...e, donnees } : e)),
  })
  const refus = (donnees: string) =>
    controler(lireFormulaire(seuil(donnees)), cher, relever(cher)).map((e) => e.code)
  expect(refus('revenu de 80 euros')).toEqual(['BORNE_INEXACTE'])
  expect(refus('revenu de 15 000 euros')).toEqual(['BORNE_INEXACTE'])
  expect(refus('revenu de 1500 €')).toEqual([])
  expect(refus('revenu de 1 500,00 euros')).toEqual([])
  for (const vide of [null, 'texte', {}, [], { segments: 3 }]) expect(codes(vide)).toContain('SEGMENT_OUBLIE')
})

test('écrit une fiche hors périmètre sans interface ni mot qui ouvrirait une traduction', () => {
  const htmlHors = '<p>Un arrêté fixe la composition du comité.</p>'
  const t = normalizeLegalText(htmlHors)
  const form = lireFormulaire({
    segments: [{ id: 'A1', classe: 'hors_perimetre', raison: 'Renvoi à un arrêté, rien de calculable.' }],
  })
  expect(controler(form, decouper(htmlHors), [])).toEqual([])
  const s = { ...source, html: htmlHors, text: t, sha256: sha256Hex(t) }
  const fiche = rendre(s, form, options)
  expect(fiche.interface).toBeNull()
  expect(
    sheetErrors(fiche.path, fiche.content, { textSha256: s.sha256, dateDebut: s.dateDebut }, true),
  ).toEqual([])
  expect(fiche.content).not.toMatch(/(?<!non )calculable/)
})

test('une ambiguïté ajoute la lecture en entrée et l’état « à qualifier » à chaque résultat', () => {
  const form = {
    ...juste,
    regles: [
      ...juste.regles,
      {
        segments: ['A1.1'],
        si: 'appréciation_lecture_1 est JourExclu',
        alors: 'recevable est faux le dernier jour',
      },
      { segments: ['A1.1'], si: 'appréciation_lecture_1 est JourInclus', alors: 'recevable est vrai' },
    ],
    ambiguites: [
      {
        segment: 'A1.1',
        question: 'Le délai inclut-il le dernier jour ?',
        lectures: [
          {
            nom: 'jour inclus',
            lecture: 'Le dernier jour compte',
            exemple: 'Demande le 1er mai',
            resultat: 'recevable',
          },
          {
            nom: 'JourExclu',
            lecture: 'Le dernier jour ne compte pas',
            exemple: 'Demande le 1er mai',
            resultat: 'irrecevable',
          },
        ],
      },
    ],
  }
  expect(codes(form)).toEqual([])
  expect(codes({ ...form, regles: juste.regles })).toEqual(['LECTURE_SANS_EFFET'])
  // L'inverse : une règle ne s'appuie pas sur une lecture que la fiche ne déclare pas.
  expect(codes({ ...form, ambiguites: [] })).toEqual(['LECTURE_SANS_AMBIGUITE'])
  const { path, content } = rendre(source, lireFormulaire(form), options)
  expect(content).toContain('-- FaitNonRenseigné')
  expect(content).toContain(`ne vaut que pour la version du ${source.dateDebut} : une date antérieure`)
  expect(
    sheetErrors(path, content, { textSha256: source.sha256, dateDebut: source.dateDebut }, true),
  ).toEqual([])
  expect(content).toContain('entrée appréciation_lecture_1 contenu optionnel de TravR5213_51Lecture1')
  expect(content).toContain('-- AideÀQualifier')
  // Les règles et la déclaration emploient les mêmes noms de lecture.
  expect(content).toContain('  -- JourInclus\n  -- JourExclu\n')
  const lectures = form.ambiguites[0]?.lectures ?? []
  const avecLectures = (l: unknown[]) =>
    codes({ ...form, ambiguites: [{ ...form.ambiguites[0], lectures: l }] })
  expect(avecLectures(lectures.map((l) => ({ ...l, nom: undefined })))).toEqual(['LECTURE_SANS_NOM'])
  expect(avecLectures(lectures.map((l) => ({ ...l, nom: 'JourExclu' })))).toContain('NOM_DOUBLE')
  expect(avecLectures(lectures.map((l, i) => (i ? l : { ...l, nom: 'DernierJour' })))).toEqual([
    'LECTURE_SANS_EFFET',
  ])

  // Un nom que le serveur écrit déjà déplacerait une variante sans que les règles le sachent.
  for (const nom of ['AideHorsChamp', 'FaitLe'])
    expect(avecLectures(lectures.map((l, i) => (i ? l : { ...l, nom })))).toContain('NOM_DOUBLE')
  // Citer les noms ne suffit pas : chaque lecture choisie doit mener à un résultat.
  const lire = (...si: string[]) =>
    codes({
      ...form,
      regles: [
        ...juste.regles,
        ...si.map((s) => ({ segments: ['A1.1'], si: s, alors: 'recevable est vrai' })),
      ],
    })
  expect(lire('appréciation_lecture_1 est inconnue : à qualifier (JourInclus ou JourExclu)')).toEqual([
    'LECTURE_SANS_EFFET',
  ])
  expect(lire('appréciation_lecture_1 est JourInclus')).toEqual(['LECTURE_SANS_EFFET'])
  for (const si of [
    'appréciation_lecture_1 = « JourInclus » ou « JourExclu »',
    "appréciation_lecture_1 == 'JourInclus' ou 'JourExclu'",
    'appréciation_lecture_1 est égale à JourInclus, ou appréciation_lecture_1 est Présent JourExclu',
    'appréciation_lecture_1 = Présent contenu JourInclus ou JourExclu',
  ])
    expect(lire(si)).toEqual([])

  // L'agent déclare lui-même l'entrée, avec ses variantes : elle n'est écrite qu'une fois.
  const declarer = (nom: string) => {
    const sienne = {
      ...form,
      entrees: [...juste.entrees, { nom, type: 'LectureDuDélai', sens: 'Lecture retenue du dernier jour.' }],
      enumerations: [
        {
          nom: 'LectureDuDélai',
          variantes: [
            { nom: 'JourInclus', sens: 'Le dernier jour compte.' },
            { nom: 'JourExclu', sens: 'Le dernier jour ne compte pas.' },
          ],
        },
      ],
      regles: form.regles.map((r) => ({ ...r, si: r.si.replace('appréciation_lecture_1', nom) })),
    }
    return sienne
  }
  for (const nom of ['appréciation_lecture_1', 'appreciation_lecture_1', 'appréciation__lecture 1']) {
    const sienne = declarer(nom)
    expect(codes(sienne)).toEqual([])
    const texte = rendre(source, lireFormulaire(sienne), options).content
    expect(texte.match(/^ {2}entrée appr[ée]ciation_lecture_1 contenu/gm)).toHaveLength(1)
    expect(texte).toContain(`entrée ${nomVariable(nom)} contenu optionnel de TravR5213_51LectureDuDélai`)
    expect(texte).not.toContain('Lecture1Choix1')
    expect(texte).toContain('  -- JourInclus\n  -- JourExclu\n')
  }

  // Son type doit couvrir chaque lecture : ni booléen, ni fait daté, ni énumération incomplète, ni doublon.
  const base = declarer('appréciation_lecture_1')
  const lecture = base.entrees.at(-1)
  for (const type of ['booléen', 'fait_date', 'liste LectureDuDélai'])
    expect(codes({ ...base, entrees: [...juste.entrees, { ...lecture, type }] })).toContain('TYPE_INVALIDE')
  const trois = [
    ...(form.ambiguites[0]?.lectures ?? []),
    { lecture: 'Autre', exemple: 'Cas', resultat: 'nul' },
  ]
  expect(codes({ ...base, ambiguites: [{ ...form.ambiguites[0], lectures: trois }] })).toContain(
    'TYPE_INVALIDE',
  )
  const discordantes = lectures.map((l, i) => ({ ...l, nom: ['DernierJour', 'AutreJour'][i] }))
  expect(codes({ ...base, ambiguites: [{ ...form.ambiguites[0], lectures: discordantes }] })).toEqual([
    'LECTURE_SANS_NOM',
  ])
  const double = { ...lecture, nom: 'appreciation_lecture_1' }
  expect(codes({ ...base, entrees: [...base.entrees, double] })).toContain('NOM_DOUBLE')

  // Un type de l'agent ne prend jamais le nom d'un type que le serveur écrit ; ses variantes reçoivent un suffixe.
  const garde = (nom: string, variante = 'Guichet') => ({
    ...form,
    entrees: [...juste.entrees, { nom: 'mode', type: nom, sens: 'Mode de dépôt de la demande.' }],
    enumerations: [{ nom, variantes: [{ nom: variante }, { nom: 'Autre' }] }],
    regles: [...form.regles, { segments: ['A1.1'], si: 'mode est connu', alors: 'recevable est vrai' }],
  })
  for (const nom of ['Lecture1', 'IssueRecevable', 'FaitDaté'])
    expect(codes(garde(nom))).toContain('NOM_DOUBLE')
  const sansDoublon = (f: unknown) => {
    expect(codes(f)).toEqual([])
    const texte = rendre(source, lireFormulaire(f), options).content
    const lignes = texte.match(/^(?: {2}-- |déclaration ).*$/gm) ?? []
    expect(new Set(lignes).size).toBe(lignes.length)
  }
  sansDoublon(garde('ModeDépôt', 'Lecture1Choix1'))
  const suffixe = garde('Mode')
  const noms = ['Lecture1Choix1Mode', 'Lecture1Choix1', 'Lecture1Choix1Mode2']
  sansDoublon({ ...suffixe, enumerations: [{ nom: 'Mode', variantes: noms.map((nom) => ({ nom })) }] })
  // L'agent déclare la lecture lui-même : son type peut s'appeler Lecture1.
  sansDoublon({
    ...base,
    entrees: [...juste.entrees, { ...lecture, type: 'Lecture1' }],
    enumerations: base.enumerations.map((e) => ({ ...e, nom: 'Lecture1' })),
  })

  // Une ambiguïté porte sur un segment existant, un seul.
  for (const segment of ['A1.1 et A2', 'A1.1.2'])
    expect(codes({ ...form, ambiguites: [{ ...form.ambiguites[0], segment }] })).toEqual(['SEGMENT_INCONNU'])
  expect(codes({ ...form, ambiguites: [{ ...form.ambiguites[0], segment: 'A1.1 (mesure M1)' }] })).toEqual([])
})

test('une citation de segment un peu bavarde est comprise ; une mesure seule est expliquée', () => {
  const cite = (segments: unknown) =>
    lireFormulaire({ ...juste, regles: [{ segments, si: 'x', alors: 'y' }] })
  expect(cite(['A1.1 (mesure M1)', 'A2 et A3', 'M1']).regles[0]?.segments).toEqual(['A1.1', 'A2', 'A3'])
  expect(cite(['M1']).regles[0]?.segments).toEqual(['M1'])
  const seule = { ...juste, regles: [...juste.regles, { ...juste.regles[0], segments: ['M1'] }] }
  const segments = decouper(source.html)
  const refus = controler(lireFormulaire(seule), segments, relever(segments))
  expect(refus.map((e) => e.message).join()).toContain('M1 est une mesure')
})

test('la fiche dit comment ses règles se lisent ensemble, sans masquer un conflit de l’article', () => {
  const { content } = rendre(source, lireFormulaire(juste), options)
  const regles = content.split('## Règles')[1]?.split('\n## ')[0] ?? ''
  // L'ordre est écrit ici en clair : l'inverser dans la convention doit faire échouer ce test.
  const ordre = [
    '- Une donnée inconnue peut avoir',
    '« Sinon » demande une condition établie fausse',
    '- Un hors champ établi l’emporte sur toutes les autres règles',
    '- Une réponse est certaine quand elle reste la même',
    'Elle l’emporte alors sur « donnée manquante » et sur « à qualifier »',
    'Une exclusion inconnue qui changerait la réponse l’empêche d’être certaine',
    '- Sans réponse certaine : si l’issue dépend d’un fait inconnu, le résultat est « donnée manquante »',
    'il est « à qualifier »',
    '- Deux règles qui donnent deux réponses différentes',
    'aucune ne l’emporte',
  ].map((t) => regles.indexOf(t))
  expect(ordre).not.toContain(-1)
  expect(ordre).toEqual([...ordre].sort((a, b) => a - b))
  expect(
    rendre(
      source,
      lireFormulaire({
        ...juste,
        regles: [],
        entrees: [],
        resultats: [],
        exemples: [],
        segments: juste.segments.map((s) => ({ ...s, classe: 'hors_perimetre' })),
      }),
      options,
    ).content,
  ).not.toContain('Lecture des règles')
})

test('une comparaison garde son opérateur, sans laisser passer de balise', () => {
  const lire = (si: string) =>
    lireFormulaire({ ...juste, regles: [{ segments: ['A1.1'], si, alors: 'recevable est vrai' }] }).regles[0]
      ?.si
  expect(lire('10 × prime > prix et 4 × part<nominal')).toBe('10 × prime > prix et 4 × part < nominal')
  expect(lire('a >= 2 et b <= 3')).toBe('a ≥ 2 et b ≤ 3')
  expect(lire('demande -> rejet')).toBe('demande → rejet')
  expect(lire('a<>b et c != d')).toBe('a ≠ b et c ≠ d')
  expect(lire('a => 5')).toBe('a ⇒ 5')
  expect(lire('<script>alert(1)</script>')).not.toMatch(/<\/?[a-z]/i)
  expect(lire('> citation')).toBe('> citation')
})

test('un mot réservé de Catala ne devient pas un nom que les règles ignorent', () => {
  const avec = (nom: string) => ({
    ...juste,
    entrees: [...juste.entrees, { nom, type: 'entier', sens: 'Voix favorables au texte.' }],
    regles: [...juste.regles, { segments: ['A1.1'], si: `${nom} est connu`, alors: 'recevable est vrai' }],
  })
  expect(codes(avec('pour'))).toEqual(['NOM_RESERVE'])
  expect(codes(avec('Maximum'))).toEqual(['NOM_RESERVE'])
  expect(codes(avec('voix_pour'))).toEqual([])
  const ligne = (...noms: string[]) => ({
    ...avec('votes'),
    entrees: [...juste.entrees, { nom: 'votes', type: 'Vote', sens: 'Vote exprimé dans la séance.' }],
    structures: [
      { nom: 'Vote', champs: noms.map((nom) => ({ nom, type: 'entier', sens: 'Nombre de voix.' })) },
    ],
  })
  expect(codes(ligne('maximum'))).toEqual(['NOM_RESERVE'])
  expect(codes(ligne('voix pour', 'voix_pour'))).toEqual(['NOM_DOUBLE'])
  expect(codes(ligne('voix_pour', 'voix_contre'))).toEqual([])
})

test('la date d’application est toujours connue ; un taux s’essaie en pourcentage ou en fraction', () => {
  const avec = (si: string) => ({
    ...juste,
    regles: [...juste.regles, { segments: ['A2'], si, alors: 'aide vaut 0' }],
  })
  for (const si of [
    'date_d_application est inconnue',
    'date_d_application=Absent',
    'date_d_application non renseignée',
  ])
    expect(codes(avec(si))).toEqual(['DATE_TOUJOURS_CONNUE'])
  for (const si of [
    'date_d_application ≥ notification inconnue',
    'date_d_application connue et notification inconnue',
  ])
    expect(codes(avec(si))).toEqual([])
  expect(codes(avec('date_d_application est antérieure à 2021, notification inconnue'))).toEqual([])

  const texte = '<p>La prime est due si le taux dépasse 105 %.</p>'
  const parts = decouper(texte)
  const essai = (donnees: string) =>
    controler(
      lireFormulaire({
        ...juste,
        segments: [{ id: 'A1', classe: 'calculable', raison: 'Fixe le seuil de la prime.' }],
        mesures: [{ id: 'M1', usage: 'taux', explication: 'Seuil de déclenchement de la prime.' }],
        exemples: [{ cas: 'limite', mesures: ['M1'], donnees, resultat: 'faux' }],
      }),
      parts,
      relever(parts),
    ).map((e) => e.code)
  for (const donnees of ['taux de 105 %', 'taux = 1,05', 'taux = 1,050'])
    expect(essai(donnees)).not.toContain('BORNE_INEXACTE')
  expect(essai('taux = 1,06')).toContain('BORNE_INEXACTE')
})

test('« un » devant un nom de seuil est un article, pas le nombre 1', () => {
  const lire = (phrase: string) => relever(decouper(`<p>${phrase}</p>`)).map((m) => m.texte)
  expect(lire('Les revenus sont inférieurs à un seuil fixé par décret.')).toEqual([])
  expect(lire('Le conseil comprend au moins un membre élu.')).toEqual(['au moins un'])
  expect(lire('La durée est supérieure à un mois.')).toEqual(['un mois'])
})

test('un nombre en lettres se lit en entier', () => {
  const lire = (phrase: string) => relever(decouper(`<p>${phrase}</p>`)).map((m) => m.texte)
  // L. 312-1-5 : le serveur relevait « huit mois ».
  expect(lire('Il entre en vigueur dix-huit mois après la publication.')).toEqual(['dix-huit mois'])
  for (const n of [
    'vingt et un jours',
    'vingt-et-un jours',
    'soixante et onze ans',
    'cent vingt jours',
    'trois cent soixante-cinq jours',
    'quatre-vingt-dix-neuf ans',
    'deux mille heures',
    'dix-sept semaines',
  ])
    expect(lire(`Le délai est de ${n}.`)).toEqual([n])
  // Deux nombres voisins restent deux nombres.
  expect(lire('Un délai de deux mois et trois jours, ou de dix ou douze ans.')).toEqual([
    'deux mois',
    'trois jours',
    'douze ans',
  ])
  expect(lire('Le conseil comprend au moins vingt et un membres.')).toEqual(['au moins vingt et un'])
  // Après un comparateur, le nombre reste entier lui aussi.
  for (const n of [
    'dix-huit mois',
    'vingt et un jours',
    'trois cent vingt jours',
    'dix-huit années',
    'trois dernières années',
    'deux premières semaines',
    'cent quatre-vingt-dix-neuf mille neuf cent quatre-vingt-dix-neuf heures',
  ])
    expect(lire(`Il a travaillé au moins ${n}.`)).toEqual([n])
  // Sans durée derrière, « premières » ou « dernières » laisse le seuil entier.
  expect(lire('Il assiste à au moins deux premières consultations.')).toEqual(['au moins deux'])
  expect(lire('Il a versé au moins trois dernières cotisations.')).toEqual(['au moins trois'])
  // Une longue suite de nombres ne ralentit pas la lecture.
  const debut = performance.now()
  lire(`${'cent '.repeat(5_000)}fin`)
  expect(performance.now() - debut).toBeLessThan(1_000)
})

test('les noms s’écrivent partout comme dans la déclaration', () => {
  const lu = lireFormulaire({
    ...juste,
    entrees: [
      ...juste.entrees,
      { nom: 'mention_D344_5_8', type: 'booléen', sens: 'Mention des documents du projet.' },
      { nom: 'Date de réception', type: 'fait_date', sens: 'Réception du dossier complet.' },
      { nom: 'statut', type: 'Statut', sens: 'Situation du demandeur.' },
    ],
    enumerations: [{ nom: 'Statut', variantes: [{ nom: 'en activité' }, { nom: 'Retraité' }] }],
    regles: [
      ...juste.regles,
      {
        segments: ['A1.1'],
        si: 'mention_D344_5_8 est vrai, Mention_D344_5_8 aussi, Date de réception est connue et statut est en activité',
        alors: 'recevable est vrai pour un retraité',
      },
    ],
  })
  expect(lu.regles.at(-1)?.si).toBe(
    'mention_d344_5_8 est vrai, mention_d344_5_8 aussi, date_de_réception est connue et statut est EnActivité',
  )
  // La prose et les valeurs d'un seul mot ne changent pas.
  expect(lu.regles.at(-1)?.alors).toBe('recevable est vrai pour un retraité')
  expect(lu.entrees.map((e) => e.nom)).toContain('mention_d344_5_8')
  expect(controler(lu, segments, mesures)).toEqual([])
  // La liste des variantes suit : l'agent suivant ne lit pas deux noms pour une même valeur.
  expect(lu.enumerations[0]?.variantes.map((v) => v.nom)).toEqual(['EnActivité', 'Retraité'])
  // La règle écrit le nom autrement que la liste : la fiche publiée doit porter le nom déclaré. Dot l'a relevé sur D312-58.
  const variantes = lireFormulaire({
    ...juste,
    enumerations: [{ nom: 'Mention', variantes: [{ nom: 'D31258ConformiteAD312105' }, { nom: 'Absente' }] }],
    regles: [
      { segments: ['A1'], si: 'mention est D312_58ConformiteAD312105 ou absente', alors: 'D312_58Autre' },
    ],
  })
  expect(variantes.regles[0]).toMatchObject({
    si: 'mention est D31258ConformiteAD312105 ou absente',
    alors: 'D312_58Autre',
  })
  // Une variante exacte reste une variante, même si un champ s'écrit pareil en minuscules.
  const jumeaux = lireFormulaire({
    entrees: [{ nom: 'tempsplein', type: 'booléen', sens: 'Travail à temps plein.' }],
    enumerations: [{ nom: 'Temps', variantes: [{ nom: 'TempsPlein' }, { nom: 'TempsPartiel' }] }],
    regles: [{ segments: ['A1'], si: 'temps est TempsPlein et tempsplein est vrai', alors: 'rien' }],
  })
  expect(jumeaux.regles[0]?.si).toBe('temps est TempsPlein et tempsplein est vrai')
  // Deux champs qui ne diffèrent que par un accent restent distincts ; un nom approché entre les deux ne change pas.
  const champ = (nom: string) => ({ nom, type: 'date', sens: 'Date reçue du dossier.' })
  const proches = lireFormulaire({
    structures: [
      { nom: 'A', champs: [champ('date_début')] },
      { nom: 'B', champs: [champ('date_debut')] },
    ],
    regles: [{ segments: ['A1'], si: 'date_début, date_debut et Date_Debut', alors: 'rien' }],
  })
  expect(proches.regles[0]?.si).toBe('date_début, date_debut et Date_Debut')
  // La date d'application est fournie par le serveur : la déclarer sans l'employer n'est pas une erreur.
  const datee = lireFormulaire({ ...juste, entrees: [...juste.entrees, champ('date_d_application')] })
  expect(controler(datee, segments, mesures)).toEqual([])
  // Un mot réservé garde son écriture : le contrôle doit le voir.
  expect(lireFormulaire({ entrees: [{ nom: 'Maximum' }] }).entrees[0]?.nom).toBe('Maximum')
})

test('une correction ne cite que ce qui change', () => {
  const base = lireFormulaire(juste)
  expect(numeroter(base)).toContain('regles :\n1. {"segments":["A1.1","A1.2"]')
  expect(numeroter(base)).toContain('ambiguites : []')
  const regle = { segments: ['A2'], si: 'recevable est vrai', alors: 'aide vaut 1 500 euros' }
  const { form, erreurs } = modifier(base, {
    remplacer: { regles: { 2: regle } },
    retirer: { exemples: [1] },
    ajouter: { exemples: [base.exemples[0]] },
  })
  expect(erreurs).toEqual([])
  const lu = lireFormulaire(form)
  expect(lu.regles).toEqual([base.regles[0] as (typeof base.regles)[0], regle])
  expect(lu.exemples).toEqual([...base.exemples.slice(1), base.exemples[0] as (typeof base.exemples)[0]])
  expect(lu.segments).toEqual(base.segments)
  // La fiche reçue n'est jamais modifiée sur place.
  expect(base).toEqual(lireFormulaire(juste))

  const refus = (m: unknown) =>
    modifier(base, m)
      .erreurs.map((e) => e.message)
      .join()
  expect(refus({ remplacer: { regles: { 9: regle } } })).toContain("regles n'a pas d'élément n° 9")
  expect(refus({ retirer: { règle: [1] } })).toContain("n'est pas une liste")
  expect(refus({ changer: {} })).toContain('« changer » est inconnu')
  expect(refus({})).toContain('ne change rien')
  // Une opération mal formée fait refuser l'ensemble, même à côté d'une opération valide.
  const ajout = { ajouter: { exemples: [base.exemples[0]] } }
  expect(refus({ ...ajout, remplacer: { regles: [regle] } })).toContain('associe un numéro')
  expect(refus({ ...ajout, retirer: { regles: 1 } })).toContain('est un tableau')
  expect(refus({ remplacer: { regles: { 1: regle } }, ajouter: { exemples: base.exemples[0] } })).toContain(
    'est un tableau',
  )
  expect(refus({ ...ajout, retirer: [1] })).toContain('modifications.retirer est un objet')
  expect(refus([regle])).toContain('modifications est un objet')
  for (const mauvais of [true, [1], '01', '1.0', 1.5, null])
    expect(refus({ retirer: { exemples: [mauvais] } })).toContain("n'a pas d'élément")
  expect(refus({ remplacer: { regles: { 1: regle } }, retirer: { regles: [1] } })).toContain(
    'à la fois remplacé et retiré',
  )
})

test('une longue fiche se découpe sans rien perdre', () => {
  const texte = ['a'.repeat(30), 'b'.repeat(250), '', 'c'.repeat(60)].join('\n')
  const parties = enParties(texte, 100)
  expect(parties.every((p) => p.length <= 100)).toBe(true)
  expect(parties.join('').replace(/\n/g, '')).toBe(texte.replace(/\n/g, ''))
  expect(enParties('court', 100)).toEqual(['court'])
})

test('un retour chariot dans un titre de section ne passe pas dans la fiche', () => {
  const titre = 'Paragraphe 2 : Qualité \r\ndes soins'
  const { content } = rendre({ ...source, sections: ['Livre II', titre] }, lireFormulaire(juste), options)
  expect(content).toContain('Hiérarchie LEGI : Livre II > Paragraphe 2 : Qualité des soins.')
  expect(content).not.toContain('\r')
})

test('une fiche v2 dit ce qu’elle change et passe le contrôle du dépôt', () => {
  const revision = { version: 2, motif: 'La v1 confondait date inconnue et date erronée' }
  const { path, content, interface: id } = rendre(source, lireFormulaire(juste), { ...options, revision })
  expect(path).toBe(`corpus/analyses/${source.legiarti}.v2.md`)
  expect(id).toBe('TravR5213_51@v2')
  expect(content).toContain('## Motif de la v2')
  expect(
    sheetErrors(path, content, { textSha256: source.sha256, dateDebut: source.dateDebut }, true),
  ).toEqual([])
})

test('un type déjà pris ailleurs change le préfixe de toute l’interface', () => {
  const collision = (texte: string) => texte.includes('énumération TravR5213_51IssueAide:')
  const fiche = rendre(source, lireFormulaire(juste), { ...options, collision })
  expect(fiche.interface).toBe('TravR5213_51V99990001@v1')
  expect(collision(fiche.content)).toBe(false)
})

test('une liste reçue dit si elle est complète', () => {
  const form = lireFormulaire({
    ...juste,
    entrees: [
      ...juste.entrees,
      { nom: 'durées', type: 'liste entier', sens: 'Durée dans chaque régime, en mois.' },
    ],
  })
  const refus = (f: unknown) => controler(lireFormulaire(f), segments, mesures).map((e) => e.code)
  const liste = { nom: 'durées', type: 'liste entier', sens: 'Durée dans chaque régime, en mois.' }
  const regle = {
    segments: ['A1.1'],
    si: 'le total de durées dépasse 12 et durées_est_complète est vrai',
    alors: 'recevable est vrai',
  }
  const complet = { ...juste, entrees: [...juste.entrees, liste], regles: [...juste.regles, regle] }
  expect(refus(complet)).toEqual([])
  expect(
    refus({ ...complet, regles: [...juste.regles, { ...regle, si: 'le total de durées dépasse 12' }] }),
  ).toEqual(['LISTE_SANS_ETAT'])
  // Un champ explicite du même nom est réutilisé ; un résultat du même nom est refusé.
  const etat = { nom: 'durées_est_complète', type: 'booléen', sens: 'La liste contient tous les régimes.' }
  const explicite = { ...complet, entrees: [...complet.entrees, etat] }
  expect(refus(explicite)).toEqual([])
  expect(
    rendre(source, lireFormulaire(explicite), options).content.match(/entrée durées_est_complète/g),
  ).toHaveLength(1)
  expect(refus({ ...complet, resultats: [...juste.resultats, etat] })).toContain('NOM_DOUBLE')
  const { path, content } = rendre(source, form, options)
  expect(content).toContain('entrée durées_est_complète contenu optionnel de booléen')
  expect(
    sheetErrors(path, content, { textSha256: source.sha256, dateDebut: source.dateDebut }, true),
  ).toEqual([])
})

test('un renvoi conditionnel et une assimilation restent dans la fiche, sans interface', () => {
  const h =
    "<p>Pour l'application des articles R. 243-59 et R. 244-3, le débiteur de la pension est assimilé à l'employeur.</p>"
  const parts = decouper(h)
  const t = normalizeLegalText(h)
  const effet = {
    segment: 'A1',
    genre: 'assimilation',
    personnes: 'Le débiteur de la pension',
    condition: "pour l'application de ces deux articles",
    effet: "Il est traité comme l'employeur.",
    articles: ['R243-59', 'R. 244-3'],
  }
  const avec = (classe: string, effets: object[], reste: object = {}) =>
    lireFormulaire({
      segments: [{ id: 'A1', classe, raison: "Assimile le débiteur à l'employeur." }],
      effets,
      ...reste,
    })
  const refus = (f: ReturnType<typeof avec>) => controler(f, parts, []).map((e) => e.code)
  expect(refus(avec('hors_perimetre', []))).toEqual(['REGLE_ECARTEE'])
  expect(refus(avec('effet', []))).toEqual(['EFFET_ABSENT'])
  expect(refus(avec('hors_perimetre', [effet], { confirmations: ['A1'] }))).toEqual(['EFFET_INVALIDE'])
  // Une disposition que le texte ne nomme pas, ou une extension sans cible, est refusée.
  expect(refus(avec('effet', [{ ...effet, articles: ['R. 243-60'] }]))).toEqual([
    'EFFET_INVALIDE',
    'EFFET_INCOMPLET',
  ])
  for (const a of ['R. 243-5', 'R243-59-1', '.', '59'])
    expect(refus(avec('effet', [{ ...effet, articles: ['R243-59', 'R244-3', a] }]))).toEqual([
      'EFFET_INVALIDE',
    ])
  // Un article nommé par le texte ne disparaît pas en silence.
  expect(refus(avec('effet', [{ ...effet, articles: ['R243-59'] }]))).toEqual(['EFFET_INCOMPLET'])
  expect(refus(avec('effet', [{ ...effet, genre: 'extension', articles: [] }]))).toEqual([
    'EFFET_INVALIDE',
    'EFFET_INCOMPLET',
  ])
  const form = avec('effet', [effet])
  expect(refus(form)).toEqual([])
  expect(sansInterface(form)).toBe(true)
  expect(estExclusion(form)).toBe(false)

  const s = { ...source, html: h, text: t, sha256: sha256Hex(t) }
  const lie = (legiarti: string, num: string, code: 'CSS' | 'CT') => ({
    legiarti,
    num,
    textId: CODES[code].id,
    code: CODES[code].title,
    dateDebut: '2020-01-01',
  })
  const cibles = [
    lie('LEGIARTI000000000001', 'R243-59', 'CT'),
    // Même numéro dans deux codes : l'identifiant serait un pari.
    lie('LEGIARTI000000000002', 'R244-3', 'CSS'),
    lie('LEGIARTI000000000003', 'R244-3', 'CT'),
  ]
  const fiche = rendre(s, form, { ...options, cibles })
  expect(fiche.interface).toBeNull()
  expect(
    sheetErrors(fiche.path, fiche.content, { textSha256: s.sha256, dateDebut: s.dateDebut }, true),
  ).toEqual([])
  expect(fiche.content).toContain('« R243-59 » (R243-59 = LEGIARTI000000000001, version du 2020-01-01)')
  expect(fiche.content).not.toContain('LEGIARTI000000000002')
  expect(fiche.content).toContain('« R. 244-3 » (R244-3 : renvoi non résolu)')
  // Autre code nommé, ou version passée : aucun identifiant.
  for (const fin of [' du code de la sécurité sociale', ' dans leur rédaction antérieure']) {
    const autre = h.replace(', le débiteur', `${fin}, le débiteur`)
    expect(rendre({ ...s, html: autre }, form, { ...options, cibles }).content).not.toContain('= LEGIARTI')
  }
  // Même article résolu par numéro, mais le passage ordinal dans une rédaction plus récente
  // n'est pas une identité vérifiée. L'ancien numéro n'est ni remplacé ni déclaré résolu.
  const ordinal = h.replace('R. 243-59 et R. 244-3', 'R. 243-59 (2e, 3e et 7e alinéa) et R. 244-3')
  const otext = normalizeLegalText(ordinal)
  const os = { ...s, dateDebut: '1988-07-01', html: ordinal, text: otext, sha256: sha256Hex(otext) }
  expect(rendre(os, form, { ...options, cibles }).content).toContain(
    'R243-59 : renvoi non résolu (identité temporelle de subdivision à vérifier)',
  )
  expect(rendre(os, form, { ...options, cibles }).content).not.toContain('R243-59 = LEGIARTI')
  expect(rendre({ ...os, dateDebut: '2021-01-01' }, form, { ...options, cibles }).content).toContain(
    'R243-59 = LEGIARTI000000000001',
  )
  // Un lien vers une ancienne version ne résout pas le numéro en son homonyme courant.
  const premiere = cibles[0]
  if (!premiere) throw new Error('Cible absente')
  const historiques = [
    { ...premiere, dateDebut: '1980-01-01', horsProjection: true, dateProjection: '2020-01-01' },
    ...cibles.slice(1),
  ]
  expect(rendre(s, form, { ...options, cibles: historiques }).content).toContain(
    'R243-59 : renvoi non résolu (lien LEGI vers LEGIARTI000000000001, version du 1980-01-01, non en vigueur à la projection)',
  )
  // Même une lignée commune ne permet pas de résoudre un alinéa déplacé : conserve le diagnostic #1274.
  expect(rendre(os, form, { ...options, cibles: historiques }).content).toContain(
    'R243-59 : renvoi non résolu (identité temporelle de subdivision à vérifier)',
  )
  // Une raison qui nie une appréciation ne doit pas ouvrir de traduction.
  const nie = {
    ...form,
    segments: [{ id: 'A1', classe: 'effet' as const, raison: 'Ne donne aucune appréciation_externe.' }],
  }
  expect(rendre(s, nie, options).content).not.toContain('appréciation_')
  // Un formulaire déposé avant cette liste se relit et se corrige sans erreur.
  const { effets: _, ...ancien } = form
  expect(numeroter(ancien)).toContain('effets : []')
  expect(modifier(ancien, { ajouter: { effets: [effet] } }).erreurs).toEqual([])
})

test('les tournures relevées sur les exclusions à tort demandent une confirmation', () => {
  for (const phrase of [
    'Les dispositions de la présente section sont applicables aux salariés.',
    'Le fait de méconnaître cet article est puni de l’amende prévue pour la troisième classe.',
    'Le fonds comporte des comptes distincts.',
    'La section spéciale supporte les dépenses en capital.',
    'Le décès du professionnel met fin à la procédure.',
  ])
    expect(poseUneRegle(phrase)).toBe(true)
  expect(poseUneRegle('Un décret en Conseil d’Etat fixe les modalités de la présente section.')).toBe(false)
})

test('un montant ou un délai ne se cache pas dans une règle non chiffrée', () => {
  const parts = decouper("<p>L'indemnité est fixée à 100 euros.</p>")
  const form = lireFormulaire({
    segments: [{ id: 'A1', classe: 'effet', raison: "Fixe l'indemnité à verser." }],
    mesures: [{ id: 'M1', usage: 'montant', explication: "Montant de l'indemnité." }],
    effets: [
      { segment: 'A1', genre: 'autre', personnes: 'bénéficiaire', effet: "L'indemnité est de cent euros." },
    ],
  })
  expect(controler(form, parts, relever(parts)).map((e) => e.code)).toEqual(['MESURE_INCOHERENTE'])
})

test('« il a 5 ans » et « article 1er » ne demandent aucune citation impossible', () => {
  const parts = decouper(
    "<p>L'enfant qui a 5 enfants à charge est assimilé au bénéficiaire de l'article 1er.</p>",
  )
  const form = lireFormulaire({
    segments: [{ id: 'A1', classe: 'effet', raison: 'Assimile cet enfant au bénéficiaire.' }],
    effets: [
      {
        segment: 'A1',
        genre: 'assimilation',
        personnes: "l'enfant",
        effet: 'Il est traité en bénéficiaire.',
        articles: ['1er'],
      },
    ],
  })
  expect(controler(form, parts, []).map((e) => e.code)).toEqual([])
})

test('Un champ qui prétend représenter des heures ne peut pas être une durée ou une simple date', () => {
  for (const c of [
    { nom: 'délai_heures', type: 'durée', sens: 'Le délai en heures' },
    { nom: 'délai', type: 'durée', sens: 'Nombre d’heures entre les deux événements.' },
    { nom: 'instant', type: 'fait_date', sens: 'Date et heure de la notification.' },
  ])
    expect(codes({ ...juste, entrees: [...juste.entrees, c] })).toContain('DUREE_INFRAJOUR')
  expect(
    codes({
      ...juste,
      entrees: [
        ...juste.entrees,
        { nom: 'délai_heures', type: 'entier', sens: 'Nombre d’heures entre les deux événements.' },
      ],
    }),
  ).not.toContain('DUREE_INFRAJOUR')
})

// Issue #1479 : « 90 jour <= 3 mois » arrête Catala 1.3.2 (« ambiguous comparison between durations in different units »).
test('Une durée reçue dit si elle se compte en jours ou en mois', () => {
  const lire = (sens: string, type = 'durée') =>
    codes({ ...juste, entrees: [...juste.entrees, { nom: 'durée_de_l_essai', type, sens }] }).includes(
      'DUREE_SANS_UNITE',
    )
  for (const sens of [
    'Durée de l’essai prévue au contrat.',
    'Durée de l’essai, en jours ou en mois.',
    // Relecture openai : ni un point de départ ni un âge ne disent l'unité.
    'Durée du contrat au jour de la demande.',
    'Durée du contrat (jour de la demande compris).',
    'Durée du travail du salarié de moins de 18 ans.',
  ])
    expect(lire(sens)).toBe(true)
  for (const sens of [
    'Durée de l’essai, en mois ou en années.',
    'Durée de l’essai comptée en jours.',
    'Durée en mois à compter du jour de la notification.',
    'Durée exprimée en semaines, à la date du 31 mars.',
    'Durée du bail, en années (salarié de moins de 26 ans compris).',
    'Nombre de jours calendaires de l’arrêt.',
    'Durée du préavis (unité : mois).',
    'Durée du préavis (mois).',
    'Durée de présence (jours calendaires).',
    'Ancienneté du salarié (années complètes).',
    'Durée du contrat exprimée en nombre entier de mois.',
  ])
    expect(lire(sens)).toBe(false)
  expect(lire('Durée des essais.', 'liste durée')).toBe(true)
  expect(lire('Nombre de jours et de mois.', 'entier')).toBe(false)
})

test('Une date civile et une heure séparée restent possibles dans le même formulaire', () => {
  const entrees = [
    ...juste.entrees,
    {
      nom: 'date_notification',
      type: 'date',
      sens: 'Jour civil de la notification ; la date et heure complètes viennent des deux entrées.',
    },
    {
      nom: 'heure_notification',
      type: 'entier',
      sens: 'Heure exacte de notification en minutes depuis minuit.',
    },
  ]
  expect(codes({ ...juste, entrees })).not.toContain('DUREE_INFRAJOUR')
})

test('les doublons et les sous-chaînes de champs ne couvrent pas le contrat', () => {
  expect(codes({ ...juste, segments: [...juste.segments, ...juste.segments.slice(0, 1)] })).toContain(
    'ELEMENT_DOUBLE',
  )
  expect(codes({ ...juste, mesures: [...juste.mesures, ...juste.mesures.slice(0, 1)] })).toContain(
    'ELEMENT_DOUBLE',
  )
  const form = {
    ...juste,
    entrees: [...juste.entrees, { nom: 'voix', type: 'entier', sens: 'Nombre de voix distinct.' }],
    resultats: [...juste.resultats, { nom: 'total', type: 'entier', sens: 'Nombre total des valeurs.' }],
    regles: [...juste.regles, { segments: ['A1.1'], si: 'autre_voix est connu', alors: 'autre_total connu' }],
  }
  expect(codes(form)).toContain('ENTREE_INUTILE')
  expect(codes(form)).toContain('RESULTAT_SANS_REGLE')
})

test('comparaison comptable, cardinalité, parité et année précédant : un classement non chiffré demande deux cas', () => {
  for (const texte of [
    'Si leur nombre excède ou n’atteint pas celui des émargements, il en est fait mention au procès-verbal.',
    'Le procès-verbal est établi en double exemplaire.',
    'Le conseil est composé à parité.',
    'Le demandeur peut bénéficier d’un seul avantage.',
    'Une seule demande peut être présentée.',
    'Le droit est considéré comme rempli pendant l’année précédant la date de suppression.',
  ]) {
    const segments = [{ id: 'A1', texte }]
    const formulaire = lireFormulaire({
      segments: [{ id: 'A1', classe: 'effet', raison: 'Conserve une règle non chiffrée.' }],
      effets: [
        {
          segment: 'A1',
          genre: 'autre',
          personnes: 'Bénéficiaires',
          condition: 'Cas de la disposition',
          effet: texte,
          articles: [],
        },
      ],
    })
    expect(controler(formulaire, segments, []).map((e) => e.code)).toContain('EFFET_CALCUL_A_INSTRUIRE')
    const justifie = {
      ...formulaire,
      segments: [
        {
          id: 'A1',
          classe: 'effet' as const,
          raison:
            'Le rédacteur doit expliquer précisément pourquoi aucune comparaison ne peut être faite localement.',
        },
      ],
      confirmations: ['A1'],
      exemples: [
        {
          cas: 'courant' as const,
          mesures: [],
          donnees: '[A1] Première situation concrète',
          resultat: 'Premier effet',
        },
        {
          cas: 'courant' as const,
          mesures: [],
          donnees: '[A1] Deuxième situation concrète',
          resultat: 'Second effet',
        },
      ],
    }
    expect(controler(justifie, segments, []).map((e) => e.code)).not.toContain('EFFET_CALCUL_A_INSTRUIRE')
  }
})

test('une plage de renvoi n’est pas résolue par ses deux bornes', () => {
  const texte = 'Les articles R. 731-4 à R. 731-7 ne sont pas applicables.'
  const segments = [{ id: 'A1', texte }]
  const form = lireFormulaire({
    segments: [{ id: 'A1', classe: 'effet', raison: 'Dérogation aux dispositions visées.' }],
    effets: [
      {
        segment: 'A1',
        genre: 'autre',
        personnes: 'Institutions',
        condition: 'Champ de la disposition',
        effet: texte,
        articles: ['R. 731-4', 'R. 731-7'],
      },
    ],
  })
  expect(controler(form, segments, []).map((e) => e.code)).toContain('PLAGE_NON_CONSERVEE')
  const effet = form.effets?.[0]
  if (!effet) throw new Error('Effet absent')
  const groupe = { ...form, effets: [{ ...effet, articles: ['R. 731-4 à R. 731-7'] }] }
  expect(controler(groupe, segments, []).map((e) => e.code)).not.toContain('PLAGE_NON_CONSERVEE')
})

test('une tutelle nomme chaque ministre dans les personnes visées (#1535)', () => {
  const industrie =
    "Le laboratoire national de métrologie et d'essais est placé sous la tutelle du ministre chargé de l'industrie."
  const fonds =
    "Le Fonds national des aides à la pierre est un établissement public national à caractère administratif placé sous la tutelle des ministres chargés du logement, de l'économie et du budget."
  expect(autoritesDeTutelle(industrie)).toEqual(['industrie'])
  expect(autoritesDeTutelle(fonds)).toEqual(['logement', 'économie', 'budget'])
  expect(
    autoritesDeTutelle(
      'La caisse est placée sous la tutelle conjointe du ministre chargé du logement et du ministre chargé de l’économie. La caisse doit agir.',
    ),
  ).toEqual(['logement', 'économie'])
  expect(
    autoritesDeTutelle(
      "I.-L'Agence est un établissement public national à caractère administratif placé sous la tutelle du ministre chargé du travail.",
    ),
  ).toEqual(['travail'])
  // Passé, transfert, condition, autre autorité : rien n'est exigé.
  for (const t of [
    "L'institut, auparavant placé sous la tutelle du ministre chargé du travail, est dissous.",
    "Si l'agence est placée sous la tutelle du ministre chargé du budget, elle lui rend compte.",
    "L'agence placée sous la tutelle du ministre chargé du travail est transférée au ministre chargé du budget.",
    "L'établissement est placé sous la tutelle de l'Etat et contribue à l'action extérieure.",
    // Relectures openai de 1ae449f0b, puis de 3f76de4fc.
    'En cas de dissolution de la fédération, le fonds est placé sous la tutelle du ministre chargé du budget.',
    'Le fonds a été un établissement public placé sous la tutelle du ministre chargé du budget.',
    'De 1990 à 2000, le fonds est placé sous la tutelle du ministre chargé du budget.',
    'Le fonds, en cas de dissolution, est placé sous la tutelle du ministre chargé du budget.',
    'Le fonds est, à titre transitoire, un établissement public placé sous la tutelle du ministre chargé du budget.',
    'Sauf décision contraire, le fonds est placé sous la tutelle du ministre chargé du budget.',
    'Le fonds est placé sous la tutelle du ministre chargé du budget, de la date de sa création à celle de sa dissolution.',
    'Le fonds est placé sous la tutelle du ministre chargé du budget, de la date de sa création.',
    'Le fonds a été placé sous la tutelle du ministre chargé du budget de 1990 à 2000.',
    'Le fonds a été placé sous la tutelle du ministre chargé du budget.',
    'Le fonds peut être placé sous la tutelle du ministre chargé du budget en cas de déficit.',
    'Le fonds est placé sous la tutelle du ministre chargé du budget en cas de déficit.',
  ])
    expect(autoritesDeTutelle(t)).toEqual([])

  const debut = performance.now()
  for (const t of [' '.repeat(200_000), ', '.repeat(100_000), ' et'.repeat(70_000), "de l'".repeat(40_000)])
    autoritesDeTutelle(`Le fonds est placé sous la tutelle du ministre chargé du budget${t}fin`)
  autoritesDeTutelle(`Le fonds ${'est '.repeat(50_000)}x sous la tutelle du ministre chargé du budget.`)
  expect(performance.now() - debut).toBeLessThan(1000)

  const refus = (genre: string, personnes: string) =>
    controler(
      lireFormulaire({
        segments: [{ id: 'A1', classe: 'effet', raison: 'Place le Fonds sous une tutelle.' }],
        effets: [
          {
            segment: 'A1',
            genre,
            personnes,
            condition: '',
            effet: 'Le Fonds est un établissement public placé sous leur tutelle.',
            articles: [],
          },
        ],
      }),
      decouper(`<p>${fonds}</p>`),
      [],
    ).map((e) => e.code)
  const tous =
    "Le Fonds national des aides à la pierre ; les ministres chargés du logement, de l'économie et du budget"
  expect(refus('affectation', tous)).toEqual([])
  // La fiche d'origine : le Fonds seul, sous « autre ». Puis un ministre oublié.
  expect(refus('autre', 'Le Fonds national des aides à la pierre')).toEqual(['TUTELLE_INCOMPLETE'])
  expect(refus('affectation', tous.replace(' et du budget', ''))).toEqual(['TUTELLE_INCOMPLETE'])
})
