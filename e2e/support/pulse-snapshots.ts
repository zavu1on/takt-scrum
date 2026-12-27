import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);

// psql replaces :'rows' with a quoted literal, so no value is ever joined with the SQL text.
const INSERT_SNAPSHOTS = `
INSERT INTO pulse_snapshots
  (id, organization_id, sprint_id, date, score, components, reasons, created_at)
SELECT gen_random_uuid(), organization_id, sprint_id, date, score, '[]', '[]', now()
FROM jsonb_to_recordset(:'rows'::jsonb)
  AS snapshot(organization_id uuid, sprint_id uuid, date date, score smallint);
`;

/**
 * Puts Pulse snapshots of past days into the database of the e2e backend. No API can create
 * them: the backend takes a snapshot only at 18:00 of the real time.
 *
 * @throws if `psql` cannot insert the rows.
 */
export async function insertPulseSnapshots(
  sprint: { organizationId: string; sprintId: string },
  snapshots: Array<{ date: string; score: number }>,
) {
  const rows = snapshots.map(({ date, score }) => ({
    organization_id: sprint.organizationId,
    sprint_id: sprint.sprintId,
    date,
    score,
  }));
  // psql reads variables only in SQL from stdin or a file, not in `-c`.
  const psql = run('docker', [
    'exec',
    '-i',
    'takt-postgres',
    'psql',
    '--no-psqlrc',
    '--username=takt',
    '--dbname=takt',
    '--set=ON_ERROR_STOP=1',
    `--set=rows=${JSON.stringify(rows)}`,
  ]);
  psql.child.stdin!.end(INSERT_SNAPSHOTS);
  await psql;
}
