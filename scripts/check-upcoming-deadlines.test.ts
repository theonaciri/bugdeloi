import { expect, test } from 'bun:test'
import { CODES } from '../packages/core/src/legi.ts'
import { upcomingDeadlines } from './check-upcoming-deadlines.ts'

test('garde les échéances de la fenêtre, bornes incluses, une fois par article et par date', () => {
  const article = {
    id: 'LEGIARTI000000000001',
    textId: CODES.CGI.id,
    num: '199',
    contentText:
      "Applicable jusqu'au 10 décembre 2026, jusqu'au 11 décembre 2026, jusqu'au 31 décembre 2026, " +
      "jusqu'au 31 décembre 2026 et jusqu'au 1er janvier 2027.",
  }
  const found = upcomingDeadlines([article], '2026-12-11', 20)
  expect(found.map((d) => [d.date, d.days_left, d.code])).toEqual([
    ['2026-12-11', 0, 'CGI'],
    ['2026-12-31', 20, 'CGI'],
  ])
})
