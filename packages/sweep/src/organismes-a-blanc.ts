import { detect } from './detectors/organisme-dissous.ts'
import { organismes } from './detectors/organismes.ts'

// Flux borné en mémoire. La projection et les articles proviennent du même instantané.
const query = `BEGIN READ ONLY;
SELECT json_build_object('id',id,'num',num,'textSha256',text_sha256,'dateDebut',date_debut,'dateFin',date_fin,'etat',etat,'contentText',content_text,'asOf',as_of)
FROM legal_article JOIN legi_state USING(text_id)
WHERE date_debut <= as_of AND (date_fin IS NULL OR date_fin > as_of)
ORDER BY id;
ROLLBACK;`
const proc = Bun.spawn(['psql', '-XqAt', '-v', 'ON_ERROR_STOP=1', '-d', 'bugdeloi', '-c', query], {
  stdout: 'pipe',
  stderr: 'inherit',
})
const counts = new Map<string, number>(organismes.map((o) => [o.nom, 0]))
let rest = ''
for await (const chunk of proc.stdout.pipeThrough(new TextDecoderStream())) {
  const lines = (rest + chunk).split('\n')
  rest = lines.pop() ?? ''
  for (const line of lines) {
    const { asOf, ...source } = JSON.parse(line)
    for (const result of detect(source, asOf)) {
      counts.set(result.org.nom, (counts.get(result.org.nom) ?? 0) + 1)
      console.log(JSON.stringify(result))
    }
  }
}
if ((await proc.exited) || rest) throw new Error('Lecture incomplète')
console.error(Object.fromEntries(counts))
