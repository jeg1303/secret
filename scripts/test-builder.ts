import 'dotenv/config';
import { getDB } from '../api/_lib/db.js';

async function run() {
  const db = getDB();
  const testId = '00000000-0000-0000-0000-000000000000';

  console.log('Testing OR query...');
  const result = await db
    .from('conversations')
    .select('id, participant_a, participant_b')
    .or(`participant_a.eq.${testId},participant_b.eq.${testId}`)
    .order('updated_at', { ascending: false });

  console.log('OR result:', result);

  console.log('Testing IN query...');
  const result2 = await db
    .from('users')
    .select('id, name')
    .in('id', [testId]);

  console.log('IN result:', result2);
}

run().catch(console.error);
