import 'dotenv/config';
import { getDB } from '../api/_lib/db.js';
import { v4 as uuidv4 } from 'uuid';
import postgres from 'postgres';

const sql = postgres(process.env.DATABASE_URL!, { ssl: 'require' });

async function run() {
  // Get the conversation we just created
  const convs = await sql`SELECT id, participant_a, participant_b FROM conversations LIMIT 1`;
  console.log('Conv:', convs[0]);
  if (!convs[0]) { console.log('No conversation found'); return; }
  const convId = convs[0].id;
  const senderId = convs[0].participant_a;

  // Try inserting a message via raw SQL first
  try {
    const [msg] = await sql`
      INSERT INTO messages (id, conversation_id, conv_type, sender_id, content, type, file_url, file_name, reactions, status)
      VALUES (${uuidv4()}, ${convId}, 'conversation', ${senderId}, 'hello', 'text', '', '', '[]', 'sent')
      RETURNING *
    `;
    console.log('Raw insert OK:', msg.id);
  } catch (e: any) {
    console.error('Raw insert error:', e.message);
    return;
  }

  // Now try via query builder with the join syntax the handler uses
  const db = getDB();
  const result = await db
    .from('messages')
    .insert({
      id:              uuidv4(),
      conversation_id: convId,
      conv_type:       'conversation',
      sender_id:       senderId,
      content:         'hello via builder',
      type:            'text',
      file_url:        '',
      file_name:       '',
      reply_to_id:     null,
      reactions:       [],
      status:          'sent',
    })
    .select('*, reply_to:reply_to_id(id, content, sender_id, deleted)')
    .single();

  console.log('Builder insert result:', result);
  await sql.end();
}

run().catch(console.error);
