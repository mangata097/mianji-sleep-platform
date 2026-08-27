import { query } from './db.js';

export async function homeSpaceId(userId: string) {
  const result = await query<{ id: string }>(`SELECT id FROM spaces WHERE owner_user_id=$1 LIMIT 1`, [userId]);
  if (!result.rowCount) throw new Error('用户空间不存在');
  return result.rows[0].id;
}

export async function canReadSubject(viewerUserId: string, subjectUserId: string) {
  if (viewerUserId === subjectUserId) return true;
  const result = await query(
    `SELECT 1 FROM spaces s JOIN memberships m ON m.space_id=s.id
     WHERE s.owner_user_id=$1 AND m.user_id=$2 AND m.status='accepted' LIMIT 1`,
    [viewerUserId, subjectUserId]
  );
  return Boolean(result.rowCount);
}

export async function readableMembers(viewerUserId: string) {
  const result = await query<{ id: string; display_name: string; channel: string | null; target: string | null; relation: string }>(
    `SELECT u.id,u.display_name,i.channel,i.target,'self' AS relation
       FROM users u LEFT JOIN LATERAL (SELECT channel,target FROM identities WHERE user_id=u.id ORDER BY created_at LIMIT 1) i ON true
      WHERE u.id=$1
     UNION ALL
     SELECT u.id,u.display_name,i.channel,i.target,'member' AS relation
       FROM spaces s JOIN memberships m ON m.space_id=s.id JOIN users u ON u.id=m.user_id
       LEFT JOIN LATERAL (SELECT channel,target FROM identities WHERE user_id=u.id ORDER BY created_at LIMIT 1) i ON true
      WHERE s.owner_user_id=$1 AND m.status='accepted' AND m.user_id<>$1
     ORDER BY relation,display_name`,
    [viewerUserId]
  );
  return result.rows.map((row) => ({ id: row.id, displayName: row.display_name, channel: row.channel, target: row.target, relation: row.relation }));
}

export async function audit(actorUserId: string | null, eventType: string, subjectUserId: string | null, metadata: Record<string, unknown> = {}) {
  await query(`INSERT INTO audit_events(actor_user_id,event_type,subject_user_id,metadata) VALUES($1,$2,$3,$4)`, [actorUserId, eventType, subjectUserId, JSON.stringify(metadata)]);
}
