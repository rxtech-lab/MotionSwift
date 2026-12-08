const prefix = 'motionswift.recap.v1.';
const dbName = 'motionswift.recap.media.v1';
const storeName = 'blobs';
let connection;
const memoryBlobs = new Map();

const storageKey = (username,year) => prefix+encodeURIComponent(username)+'.'+year;

function openDb() {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (!connection) {
    connection = new Promise((resolve,reject) => {
      const request = indexedDB.open(dbName,1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(storeName)) {
          request.result.createObjectStore(storeName);
        }
      };
      request.onerror = () => { connection = undefined; reject(request.error); };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => { db.close(); connection = undefined; };
        resolve(db);
      };
    }).catch(() => null);
  }
  return connection;
}

async function runTx(mode,work) {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve,reject) => {
    const tx = db.transaction(storeName,mode);
    let req;
    tx.oncomplete = () => resolve(req?.result);
    tx.onabort = () => reject(tx.error || Error('Recap storage transaction aborted'));
    try { req = work(tx.objectStore(storeName)); }
    catch (error) { tx.abort(); reject(error); }
  });
}

async function readBlob(key) {
  if (!key) return null;
  try {
    const stored = await runTx('readonly',store => store.get(key));
    if (stored instanceof Blob) return stored;
  } catch {}
  return memoryBlobs.get(key) ?? null;
}

async function writeBlobs(entries) {
  if (!entries.length) return;
  for (const {key,blob} of entries) memoryBlobs.set(key,blob);
  try {
    await runTx('readwrite',store => {
      for (const {key,blob} of entries) store.put(blob,key);
    });
  } catch {}
}

function allRecords() {
  if (typeof localStorage === 'undefined') return [];
  const items = [];
  for (let i=0;i<localStorage.length;i++) {
    const key = localStorage.key(i);
    if (!key?.startsWith(prefix)) continue;
    try {
      const parsed = JSON.parse(localStorage.getItem(key));
      if (parsed && typeof parsed === 'object') items.push(parsed);
    } catch {}
  }
  return items;
}

async function collectUnusedBlobs() {
  const live = new Set();
  for (const record of allRecords()) {
    for (const asset of record.project?.assets ?? []) {
      if (asset.blobKey) live.add(asset.blobKey);
    }
    if (record.soundtrack?.blobKey) live.add(record.soundtrack.blobKey);
  }
  for (const key of memoryBlobs.keys()) {
    if (!live.has(key)) memoryBlobs.delete(key);
  }
  try {
    const keys = await runTx('readonly',store => store.getAllKeys());
    const stale = (keys ?? []).filter(key => !live.has(key));
    if (stale.length) {
      await runTx('readwrite',store => {
        for (const key of stale) store.delete(key);
      });
    }
  } catch {}
}

export async function loadLocalRecap(username,year) {
  if (typeof localStorage === 'undefined' || !username || !year) return null;
  let record;
  try {
    const raw = localStorage.getItem(storageKey(username,year));
    if (!raw) return null;
    record = JSON.parse(raw);
  } catch { return null; }
  if (!record || record.version !== 1) return null;
  const blobs = new Map();
  for (const asset of record.project?.assets ?? []) {
    const blob = await readBlob(asset.blobKey);
    if (blob) blobs.set(asset.id,blob);
  }
  let soundtrackBlob = null;
  if (record.soundtrack?.blobKey) {
    soundtrackBlob = await readBlob(record.soundtrack.blobKey);
  }
  return {record,blobs,soundtrackBlob};
}

export async function saveLocalRecap(username,year,state,blobs=new Map(),soundtrackBlob=null) {
  if (typeof localStorage === 'undefined' || !username || !year) return null;
  const staged = [];
  let project = state.project;
  if (project) {
    const assets = [];
    for (const asset of project.assets ?? []) {
      const blob = blobs.get(asset.id);
      if (asset.blobKey) {
        if (blob && !(await readBlob(asset.blobKey))) staged.push({key:asset.blobKey,blob});
        assets.push(asset);
      } else if (blob) {
        const key = crypto.randomUUID();
        staged.push({key,blob});
        assets.push({...asset,blobKey:key});
      }
    }
    project = {...project,assets};
  }
  let soundtrack = state.soundtrack ?? null;
  if (soundtrack && soundtrackBlob) {
    const key = soundtrack.blobKey || crypto.randomUUID();
    if (!soundtrack.blobKey || !(await readBlob(key))) staged.push({key,blob:soundtrackBlob});
    soundtrack = {...soundtrack,blobKey:key};
  }
  await writeBlobs(staged);
  const record = {
    version:1,
    answers:state.answers,
    project,
    soundtrack,
    chat:Array.isArray(state.chat) ? state.chat.slice(-24) : [],
    customized:Boolean(state.customized),
    updatedAt:Date.now(),
  };
  localStorage.setItem(storageKey(username,year),JSON.stringify(record));
  collectUnusedBlobs().catch(() => {});
  return record;
}

export async function clearLocalRecap(username,year) {
  if (typeof localStorage === 'undefined' || !username || !year) return;
  localStorage.removeItem(storageKey(username,year));
  await collectUnusedBlobs().catch(() => {});
}
