import { join } from 'node:path'
import { replayCatala } from './catala-replay.ts'

if (import.meta.main) {
  const script = await Bun.file(join(import.meta.dir, 'mutation.py')).text()
  const result = await replayCatala<{
    totalMutants: number
    killedMutants: number
    killScorePct: number
    meetsN4Threshold: boolean
  }>(script)
  await Bun.write(join(import.meta.dir, 'mutation-summary.json'), `${JSON.stringify(result, null, 2)}\n`)
  console.log(
    `Mutation Catala C0.6 : ${result.killedMutants}/${result.totalMutants} (${result.killScorePct} %).`,
  )
  if (!result.meetsN4Threshold) process.exitCode = 1
}
