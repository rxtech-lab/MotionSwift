import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {database,databaseUrl} from '../db.mjs';
import {validateDefinition} from './definition.mjs';
import {wrapId,yearWrapDefinition} from './templates.mjs';

const showcaseOwner = 'motionswift:showcase';
const showcaseAppId = 'ac014b6a-b056-4e74-87b4-1ea053d39aee';

const hash = token => createHash('sha256').update(token).digest('hex');
const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
const idPattern = /^[a-f0-9-]{36}$/;
const selection = `SELECT v.id,v.app_id,v.definition,v.created_at,p.status,p.reason
  FROM interactive_app_versions v LEFT JOIN interactive_app_publications p ON p.version_id=v.id`;
const version = row => row && ({
  id:row.id,appId:row.app_id,definition:validateDefinition(JSON.parse(row.definition),{allowSoundtrack:true}),
  createdAt:row.created_at,status:row.status ?? null,reason:row.reason ?? null,
});

async function rows(sql,args=[]) {
  return (await database().execute({sql,args})).rows;
}

export async function ownedApps(owner,appId) {
  if (!appId) {
    const data = await rows(`${selection} JOIN interactive_apps a ON a.id=v.app_id WHERE a.owner=? AND
      v.rowid=(SELECT max(n.rowid) FROM interactive_app_versions n WHERE n.app_id=a.id) ORDER BY v.rowid DESC`,[owner]);
    return {ownerKey:hash('app-studio:'+owner),apps:data.map(version)};
  }
  const data = await rows(`${selection} JOIN interactive_apps a ON a.id=v.app_id WHERE a.owner=? AND a.id=? ORDER BY v.rowid DESC`,[owner,appId]);
  if (!data.length) return null;
  const links = await rows(`SELECT l.id,l.version_id FROM interactive_app_links l JOIN interactive_app_versions v ON v.id=l.version_id
    WHERE v.app_id=? AND l.revoked_at IS NULL ORDER BY l.created_at DESC`,[appId]);
  return {ownerKey:hash('app-studio:'+owner),versions:data.map(version),links:links.map(link => ({id:link.id,versionId:link.version_id}))};
}

export async function saveApp(owner,appId,definition) {
  const app = validateDefinition(definition);
  const id = randomUUID();
  const now = Date.now();
  const savedApp = appId ?? randomUUID();
  const writes = [];
  if (!appId) writes.push({sql:'INSERT INTO interactive_apps VALUES (?,?,?)',args:[savedApp,owner,now]});
  writes.push({sql:`INSERT INTO interactive_app_versions (id,app_id,definition,created_at)
    SELECT ?,id,?,? FROM interactive_apps WHERE id=? AND owner=?`,args:[id,JSON.stringify(app),now,savedApp,owner]});
  const results = await database().batch(writes,'write');
  return results.at(-1).rowsAffected ? {id,appId:savedApp,definition:app,createdAt:now,status:null,reason:null} : null;
}

export async function ownedVersion(owner,id) {
  if (!idPattern.test(id) || !owner) return null;
  const [row] = await rows(`${selection} JOIN interactive_apps a ON a.id=v.app_id WHERE v.id=? AND a.owner=?`,[id,owner]);
  return version(row) ?? null;
}

export async function createLink(owner,id) {
  if (!await ownedVersion(owner,id)) return null;
  const token = randomBytes(32).toString('base64url');
  const link = randomUUID();
  await database().execute({sql:'INSERT INTO interactive_app_links VALUES (?,?,?,?,NULL)',args:[link,hash(token),id,Date.now()]});
  return {id:link,url:'/apps/shared/'+token};
}

export async function revokeLink(owner,id,link) {
  if (!await ownedVersion(owner,id)) return false;
  const result = await database().execute({sql:'UPDATE interactive_app_links SET revoked_at=? WHERE id=? AND version_id=? AND revoked_at IS NULL',
    args:[Date.now(),link,id]});
  return !!result.rowsAffected;
}

export async function sharedVersion(token) {
  if (!databaseUrl() || !tokenPattern.test(token)) return null;
  const [row] = await rows(`${selection} JOIN interactive_app_links l ON l.version_id=v.id WHERE l.token_hash=? AND l.revoked_at IS NULL`,[hash(token)]);
  return version(row) ?? null;
}

export async function publicVersion(id) {
  if (!databaseUrl() || !idPattern.test(id)) return null;
  const [row] = await rows(`${selection} WHERE v.id=? AND p.status='approved'`,[id]);
  return version(row) ?? null;
}

// This projection is shared by the gallery and the permanent Year Wrap address.
const approved = `FROM interactive_app_publications p JOIN interactive_app_versions v ON v.id=p.version_id
  WHERE p.status='approved'`;

export async function publicAddress(id) {
  if (!databaseUrl()) return null;
  if (id === wrapId) {
    const [row] = await rows(`SELECT v.id ${approved} AND v.app_id=? ORDER BY v.rowid DESC LIMIT 1`,[showcaseAppId]);
    return row?.id ?? null;
  }
  if (!idPattern.test(id)) return null;
  const [row] = await rows(`SELECT v.id ${approved} AND v.id=?`,[id]);
  return row?.id ?? null;
}

export async function publicExamples() {
  if (!databaseUrl()) return [];
  const data = await rows(`SELECT v.id,v.definition ${approved} AND (v.app_id<>? OR v.rowid=(
    SELECT max(s.rowid) FROM interactive_app_versions s JOIN interactive_app_publications sp ON s.id=sp.version_id
    WHERE s.app_id=v.app_id AND sp.status='approved'
  )) ORDER BY v.app_id=? DESC,p.changed_at DESC,v.id DESC`,[showcaseAppId,showcaseAppId]);
  return data.map(row => ({id:row.id,title:JSON.parse(row.definition).title,href:'/apps/'+row.id,poster:'/api/apps/'+row.id+'/poster'}));
}

export async function saveYearWrap(soundtrack) {
  if (!soundtrack) throw Error('Configure the licensed Year Wrap soundtrack before provisioning.');
  const definition = validateDefinition(yearWrapDefinition(soundtrack),{allowSoundtrack:true});
  const serialized = JSON.stringify(definition);
  const tx = await database().transaction('write');
  try {
    await tx.execute({sql:'INSERT INTO interactive_apps VALUES (?,?,?) ON CONFLICT(id) DO NOTHING',
      args:[showcaseAppId,showcaseOwner,Date.now()]});
    const {rows:[existing]} = await tx.execute({sql:`${selection} WHERE v.app_id=? AND v.definition=? ORDER BY v.rowid DESC LIMIT 1`,
      args:[showcaseAppId,serialized]});
    if (existing) {
      await tx.commit();
      return version(existing);
    }
    const id = randomUUID(), createdAt = Date.now();
    await tx.execute({sql:'INSERT INTO interactive_app_versions (id,app_id,definition,created_at) VALUES (?,?,?,?)',
      args:[id,showcaseAppId,serialized,createdAt]});
    await tx.commit();
    return {id,appId:showcaseAppId,definition,createdAt,status:null,reason:null};
  } finally {tx.close();}
}

export async function withdrawYearWrap(id) {
  if ((await ownedVersion(showcaseOwner,id))?.appId !== showcaseAppId) return false;
  await withdrawVersion(id);
  return true;
}

export async function publicPoster(id) {
  if (!databaseUrl() || !idPattern.test(id)) return null;
  const [row] = await rows("SELECT poster FROM interactive_app_publications WHERE version_id=? AND status='approved'",[id]);
  return row?.poster ?? null;
}

export async function submitReview(id,policyId,review) {
  const submission = randomUUID();
  const started = await database().execute({sql:`INSERT INTO interactive_app_publications VALUES (?,?,?,'pending',NULL,NULL,?)
    ON CONFLICT(version_id) DO UPDATE SET submission_id=excluded.submission_id,policy_id=excluded.policy_id,
      status='pending',reason=NULL,poster=NULL,changed_at=excluded.changed_at
    WHERE interactive_app_publications.status NOT IN ('approved','rejected')`,
    args:[id,submission,policyId,Date.now()]});
  if (started.rowsAffected) {
    const {status,reason,poster} = await review();
    await database().execute({sql:`UPDATE interactive_app_publications SET status=?,reason=?,poster=?,changed_at=?
      WHERE version_id=? AND submission_id=? AND status='pending'`,args:[status,reason,poster ?? null,Date.now(),id,submission]});
  }
  const [row] = await rows('SELECT status,reason FROM interactive_app_publications WHERE version_id=?',[id]);
  return {status:row?.status ?? 'withdrawn',reason:row?.reason ?? null};
}

export async function withdrawVersion(id) {
  await database().execute({sql:`UPDATE interactive_app_publications SET status='withdrawn',poster=NULL,reason=NULL,changed_at=?
    WHERE version_id=? AND status IN ('pending','approved')`,args:[Date.now(),id]});
}
