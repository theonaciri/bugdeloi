import { expect, test } from 'bun:test'
import { findingEvidence } from './finding-certificate.ts'

test('un extrait CADUC ne surligne que l’expression relevée', () => {
  const { excerpts } = findingEvidence({
    proof: {
      matches: [
        {
          paragraph: 1,
          expression: 'jusqu’au 31 décembre 2010',
          excerpt: 'Le crédit s’applique jusqu’au 31 décembre 2010 aux dépenses.',
        },
        { paragraph: 2, expression: 'absente', excerpt: 'Un extrait sans l’expression.' },
      ],
    },
  })
  expect(excerpts).toEqual([
    { before: 'Le crédit s’applique ', marked: 'jusqu’au 31 décembre 2010', after: ' aux dépenses.' },
    { before: '', marked: 'Un extrait sans l’expression.', after: '' },
  ])
})
