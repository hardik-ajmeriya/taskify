/**
 * Reports the SHAPE of each Supabase credential without printing any of it.
 * Use when a key is rejected and you need to know which one and why.
 */
import 'dotenv/config';

type Shape = {
  present: boolean;
  length: number;
  prefix: string;
  kind: string;
  role: string;
  problems: string[];
};

function describe(raw: string | undefined): Shape {
  const problems: string[] = [];
  if (!raw) return { present: false, length: 0, prefix: '-', kind: '-', role: '-', problems: ['not set'] };

  if (raw !== raw.trim()) problems.push('has leading/trailing whitespace');
  if (/\s/.test(raw.trim())) problems.push('contains a space or newline IN THE MIDDLE — it got line-wrapped on copy');
  if (/^['"]|['"]$/.test(raw.trim())) problems.push('wrapped in quotes — remove them');

  const v = raw.trim().replace(/^['"]|['"]$/g, '');
  let kind = 'unknown';
  let role = 'unknown';

  if (v.startsWith('sb_publishable_')) { kind = 'new-style publishable'; role = 'anon / publishable'; }
  else if (v.startsWith('sb_secret_'))  { kind = 'new-style secret';      role = 'service_role / secret'; }
  else if (v.split('.').length === 3) {
    kind = 'legacy JWT';
    // Every Supabase JWT header base64-encodes to "eyJ". Anything before it
    // is a stray keystroke that survives a paste and breaks the key silently.
    if (!v.startsWith('eyJ')) {
      const junk = v.slice(0, v.indexOf('eyJ') === -1 ? 1 : v.indexOf('eyJ'));
      problems.push(`starts with "${junk}" before the JWT — delete those ${junk.length} character(s)`);
    }
    try {
      const body = JSON.parse(Buffer.from(v.split('.')[1]!, 'base64url').toString('utf8'));
      role = String(body.role ?? 'no role claim');
      if (body.iss !== 'supabase') problems.push(`iss is "${body.iss}", expected "supabase" — this may be the JWT secret, not an API key`);
    } catch { problems.push('middle segment is not valid base64url JSON — key is truncated or mangled'); }
  } else {
    problems.push('neither a 3-segment JWT nor an sb_ key — wrong value entirely');
  }

  return { present: true, length: v.length, prefix: v.slice(0, 12) + '…', kind, role, problems };
}

const rows: Array<[string, Shape]> = [
  ['NEXT_PUBLIC_SUPABASE_ANON_KEY', describe(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)],
  ['SUPABASE_SERVICE_ROLE_KEY',     describe(process.env.SUPABASE_SERVICE_ROLE_KEY)],
];

console.log(`\nNEXT_PUBLIC_SUPABASE_URL = ${process.env.NEXT_PUBLIC_SUPABASE_URL ?? '(not set)'}\n`);

for (const [name, s] of rows) {
  console.log(name);
  console.log(`  length   ${s.length}`);
  console.log(`  starts   ${s.prefix}`);
  console.log(`  kind     ${s.kind}`);
  console.log(`  role     ${s.role}`);
  console.log(`  issues   ${s.problems.length ? s.problems.join('; ') : 'none'}`);
  console.log('');
}

const anon = rows[0]![1];
const svc = rows[1]![1];
if (anon.role.includes('service')) console.log('>> The anon slot holds a service_role key. Swap them.');
if (svc.role === 'anon') console.log('>> The service_role slot holds the anon key. Swap them.');
if (anon.kind !== svc.kind && anon.kind !== 'unknown' && svc.kind !== 'unknown')
  console.log('>> One key is new-style (sb_) and the other legacy (JWT). Use the matching pair from the same section of the API page.');
