import { getRawSql } from './db.js';
import { ensurePushTable } from './push.js';
import { ensurePasswordResetsTable } from './username.js';
import { ensureCallLogsTable } from './callLogs.js';

/**
 * Safely deletes a user and all dependent rows inside a Postgres transaction.
 * Fixes the schema bug where groups.created_by and messages.sender_id are
 * NOT NULL REFERENCES users(id) ON DELETE SET NULL (which caused DELETE to crash).
 */
export async function deleteUserCompletely(userId: string): Promise<void> {
  await ensurePushTable().catch(() => {});
  await ensurePasswordResetsTable().catch(() => {});
  await ensureCallLogsTable().catch(() => {});

  const sql = getRawSql();
  await sql.begin(async (tx: any) => {
    // 1. Delete auxiliary records
    await tx`DELETE FROM push_subscriptions WHERE user_id = ${userId}`.catch(() => {});
    await tx`DELETE FROM password_resets WHERE user_id = ${userId}`.catch(() => {});
    await tx`DELETE FROM call_logs WHERE caller_id = ${userId} OR callee_id = ${userId}`.catch(() => {});

    // 2. Delete friend requests & friendships
    await tx`DELETE FROM friend_requests WHERE from_id = ${userId} OR to_id = ${userId}`;
    await tx`DELETE FROM friendships WHERE user_a = ${userId} OR user_b = ${userId}`;

    // 3. Delete 1-to-1 conversations & their messages
    const convs = await tx`
      SELECT id FROM conversations
      WHERE participant_a = ${userId} OR participant_b = ${userId}
    `;
    const convIds = Array.from(convs).map((c: any) => c.id);
    if (convIds.length) {
      await tx`DELETE FROM messages WHERE conv_type = 'conversation' AND conversation_id = ANY(${convIds})`;
      await tx`DELETE FROM conversations WHERE id = ANY(${convIds})`;
    }

    // 4. Delete messages sent by this user in groups (and clear any reply_to references)
    const userMsgs = await tx`SELECT id FROM messages WHERE sender_id = ${userId}`;
    const msgIds = Array.from(userMsgs).map((m: any) => m.id);
    if (msgIds.length) {
      await tx`UPDATE messages SET reply_to_id = NULL WHERE reply_to_id = ANY(${msgIds})`;
      await tx`UPDATE groups SET last_message_id = NULL WHERE last_message_id = ANY(${msgIds})`;
      await tx`DELETE FROM messages WHERE id = ANY(${msgIds})`;
    }

    // 5. Remove group memberships
    await tx`DELETE FROM group_members WHERE user_id = ${userId}`;

    // 6. Reassign or delete groups created by this user
    const ownedGroups = await tx`SELECT id FROM groups WHERE created_by = ${userId}`;
    for (const g of Array.from(ownedGroups) as any[]) {
      const remaining = await tx`
        SELECT user_id FROM group_members WHERE group_id = ${g.id} LIMIT 1
      `;
      if (remaining.length) {
        await tx`UPDATE groups SET created_by = ${remaining[0].user_id} WHERE id = ${g.id}`;
      } else {
        await tx`DELETE FROM messages WHERE conv_type = 'group' AND conversation_id = ${g.id}`;
        await tx`DELETE FROM groups WHERE id = ${g.id}`;
      }
    }

    // 7. Finally delete the user row itself
    await tx`DELETE FROM users WHERE id = ${userId}`;
  });
}
