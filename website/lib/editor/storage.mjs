const prefix = 'motionswift.project.v1.';
const lockName = 'motionswift.projects.v1';
const dbName = 'motionswift.media.v1';
let connection;

export class SaveConflict extends Error {
  constructor() { super('Another tab changed this project. Save your edit as a separate project.'); }
}

function locked(action) {
  if (!navigator.locks) throw Error('Local saves require a secure browser with Web Locks');
  return navigator.locks.request(lockName, action);
}

function openMedia() {
  if (!connection) connection = new Promise((resolve, reject) => {
    const request = indexedDB.open(dbName,1);
    request.onupgradeneeded = () => request.result.createObjectStore('files');
    request.onerror = () => { connection = undefined; reject(request.error); };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => { db.close(); connection = undefined; };
      resolve(db);
    };
  });
  return connection;
}

// A request's success precedes the transaction commit. Resolve only after oncomplete.
async function mediaTransaction(mode, work) {
  const db = await openMedia();
  return new Promise((resolve,reject) => {
    const tx = db.transaction('files',mode);
    let result;
    tx.oncomplete = () => resolve(result?.result);
    tx.onabort = () => reject(tx.error || Error('Media transaction aborted'));
    try { result = work(tx.objectStore('files')); }
    catch (error) { tx.abort(); reject(error); }
  });
}

function record(id) {
  const value = localStorage.getItem(prefix + id);
  return value ? JSON.parse(value) : null;
}

function records() {
  const result = [];
  for (let i=0; i<localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key?.startsWith(prefix)) result.push(JSON.parse(localStorage.getItem(key)));
  }
  return result;
}

async function removeKeys(keys) {
  if (keys.length) await mediaTransaction('readwrite',store => { for (const key of keys) store.delete(key); });
}

async function collect() {
  const live = new Set(records().flatMap(project => project.assets.map(asset => asset.blobKey)));
  const keys = await mediaTransaction('readonly',store => store.getAllKeys());
  await removeKeys(keys.filter(key => !live.has(key)));
}

export const cleanMedia = () => locked(collect);
export const readAsset = (projectId,assetId) => locked(async () => {
  const asset = record(projectId)?.assets.find(item => item.id === assetId);
  if (asset) return mediaTransaction('readonly',store => store.get(asset.blobKey));
});
// Most recently edited first; records saved before updatedAt existed fall back to name order.
export const listProjects = () => locked(() => records().map(({id,name,revision,commit,scenes,width,height,fps,updatedAt}) =>
  ({id,name,revision,commit,width,height,fps,updatedAt:updatedAt ?? 0,sceneCount:scenes.length,
    frames:scenes.reduce((sum,scene) => sum + (scene.duration ?? 0),0),
    background:scenes[0]?.background,composition:scenes[0]?.composition}))
  .sort((a,b) => b.updatedAt - a.updatedAt || a.name.localeCompare(b.name)));

export const openProject = id => locked(async () => {
  const project = record(id);
  if (!project) return null;
  const blobs = new Map();
  // The editing tab holds the actual Blobs throughout its undo history and outstanding saves.
  for (const asset of project.assets) {
    const blob = await mediaTransaction('readonly',store => store.get(asset.blobKey));
    if (blob) blobs.set(asset.id,blob);
  }
  return {project,blobs};
});

export const saveProject = (project, expected, blobs) => locked(async () => {
  const current = record(project.id);
  if ((current?.commit ?? null) !== expected || (current && current.revision > project.revision)) throw new SaveConflict();
  const old = new Map((current?.assets ?? []).map(asset => [asset.id,asset]));
  const staged = [];
  const assets = [];
  for (const asset of project.assets) {
    const existing = old.get(asset.id);
    if (existing && await mediaTransaction('readonly',store => store.count(existing.blobKey))) {
      assets.push(existing);
    } else {
      const blob = blobs.get(asset.id);
      if (!blob) throw Error('Missing media ' + asset.name);
      const key = crypto.randomUUID();
      assets.push({...asset,blobKey:key});
      staged.push({key,blob});
    }
  }
  const saved = {...project, assets, commit:crypto.randomUUID(), updatedAt:Date.now()};
  try {
    if (staged.length) await mediaTransaction('readwrite',store => {
      for (const {key,blob} of staged) store.add(blob,key);
    });
    localStorage.setItem(prefix + project.id, JSON.stringify(saved));
  } catch (error) {
    await removeKeys(staged.map(item => item.key));
    throw error;
  }
  // A failed maintenance pass must never make a committed revision appear unsaved.
  if (current?.assets.some(a => !assets.some(next => next.blobKey === a.blobKey))) await collect().catch(() => {});
  return saved;
});

export const deleteProject = (id, expected) => locked(async () => {
  if (record(id)?.commit !== expected) throw new SaveConflict();
  localStorage.removeItem(prefix + id);
  await collect();
});
