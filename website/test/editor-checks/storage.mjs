import assert from 'node:assert/strict';
import path from 'node:path';
import {expect} from '@playwright/test';
import {apply,dialog,draw,fixture,openExample,record,rename,saved,savedPlayhead} from './helpers.mjs';

export async function videoPixel(p,value,frame=0) {
  await draw(p,frame);
  await expect.poll(()=>p.locator('canvas').evaluate(c=>c.getContext('2d').getImageData(100,100,1,1).data[0])).toBe(value);
}
const keys=p=>p.evaluate(()=>new Promise((ok,fail)=>{
  const r=indexedDB.open('motionswift.media.v1',1);
  r.onsuccess=()=>{const db=r.result;const q=db.transaction('files').objectStore('files').getAllKeys();q.onsuccess=()=>{ok(q.result);db.close();};q.onerror=()=>fail(q.error);};
}));
async function importMedia(p,file,replace=false) {
  const d=await dialog(p,replace?'Replace video':'Add layer');
  if(!replace) await d.getByLabel('Layer type').selectOption('video');
  await d.getByLabel('Video file').setInputFiles(path.join(fixture,'media',file+'.mp4'));await apply(d);
}

export async function debounceChecks(p,site) {
  const started = Date.now();
  await p.clock.install({time:started});
  const url = await openExample(p,site,'Blank');
  await p.clock.pauseAt(started + 60_000);
  const initial = await record(p);

  await rename(p,'First edit');
  await p.clock.runFor(2000);
  assert.equal((await record(p)).commit,initial.commit);
  await rename(p,'Latest edit');
  await expect(p.getByRole('button',{name:'Rename project'})).toHaveText('Latest edit');
  await p.clock.runFor(2999);
  assert.equal((await record(p)).commit,initial.commit);
  await expect(p.locator('[data-save]')).toHaveAttribute('data-save','saving');
  await p.clock.runFor(1);
  await saved(p);
  assert.equal((await record(p)).name,'Latest edit');

  await draw(p,12);
  await saved(p);
  await p.clock.runFor(2999);
  assert.equal((await record(p)).playhead,0);
  await p.clock.runFor(1);
  await savedPlayhead(p,12);
  await saved(p);

  await rename(p,'Saved before leaving');
  await draw(p,24);
  await expect(p.locator('[data-save]')).toHaveAttribute('data-save','saving');
  await p.getByRole('link',{name:'Back to gallery'}).click();
  const reopened = p.getByRole('link',{name:'Open Saved before leaving'});
  await expect(reopened).toBeVisible();
  // The save was flushed while time was paused. Let the reopened page hydrate on its own clock.
  await p.clock.resume();
  await reopened.click();
  await expect(p).toHaveURL(url);
  await expect(p.getByRole('slider',{name:'Playhead'})).toHaveValue('24');
  assert.equal((await record(p)).name,'Saved before leaving');

  await draw(p,36);
  await saved(p);
  await p.getByRole('link',{name:'Back to gallery'}).click();
  await p.getByRole('link',{name:'Open Saved before leaving'}).click();
  await expect(p.getByRole('slider',{name:'Playhead'})).toHaveValue('36');
  console.log('Autosave coalesced edits, saved the playhead quietly and flushed pending changes before leaving');
}

export async function storageChecks(p,site) {
  const context=p.context(), url=await openExample(p,site,'Blank');
  await importMedia(p,'A');await saved(p);
  const imported=await record(p);
  await p.getByRole('button',{name:'Undo',exact:true}).click();await saved(p);
  const undone=await record(p);
  assert.deepEqual(undone.assets,[]);
  assert.equal(undone.revision,imported.revision+1);
  assert.ok(!(await keys(p)).includes(imported.assets[0].blobKey));
  await p.getByRole('button',{name:'Redo',exact:true}).click();await saved(p);
  const restored=await record(p);
  assert.equal(restored.assets[0].id,imported.assets[0].id);
  assert.equal(restored.revision,undone.revision+1);
  await videoPixel(p,0);await videoPixel(p,255,60);await draw(p,0);await saved(p);
  const originalKeys=await keys(p);
  await p.evaluate(()=>{
    const add=IDBObjectStore.prototype.add,commit=Storage.prototype.setItem;
    IDBObjectStore.prototype.add=function(...args){if(window.storageFault==='idb')throw new DOMException('Simulated quota','QuotaExceededError');return add.apply(this,args);};
    Storage.prototype.setItem=function(key,value){
      if(key.startsWith('motionswift.project.v1.')){
        if(window.storageFault==='commit')throw new DOMException('Simulated quota','QuotaExceededError');
        if(window.storageFault==='pause')alert('Staged media');
      }
      return commit.call(this,key,value);
    };
    window.storageFault='idb';
  });
  await importMedia(p,'B',true);
  for(const fault of ['idb','commit']){
    if(fault==='commit'){await p.evaluate(()=>window.storageFault='commit');await p.getByRole('button',{name:'Retry save'}).click();}
    await expect(p.locator('[data-save]')).toHaveText('Save failed');await videoPixel(p,255);
    const fresh=await context.newPage();await fresh.goto(url);await saved(fresh);await videoPixel(fresh,0);
    assert.deepEqual(await keys(fresh),originalKeys);await fresh.close();
  }
  await p.evaluate(()=>window.storageFault='pause');
  const paused=p.waitForEvent('dialog'), retry=p.getByRole('button',{name:'Retry save'}).click();
  const staged=await paused;
  const gallery=await context.newPage();
  const navigation=gallery.goto(site+'/video-studio',{waitUntil:'commit'});
  await navigation;await staged.accept();await retry;await saved(p);await gallery.close();await p.reload();await videoPixel(p,255);
  assert.equal((await keys(p)).length,1);
  await videoPixel(p,0,60);await savedPlayhead(p,60);
  // Remove the referenced file temporarily, then repair the store while the preview remains open.
  const missing=await context.newPage();
  await p.evaluate(()=>new Promise(done=>{
    const open=indexedDB.open('motionswift.media.v1',1);open.onsuccess=()=>{
      const db=open.result, tx=db.transaction('files','readwrite'), store=tx.objectStore('files');
      const read=store.openCursor();read.onsuccess=()=>{const entry=read.result;
        window.missingVideo={key:entry.key,blob:entry.value};entry.delete();};
      tx.oncomplete=()=>{db.close();done();};
    };
  }));
  await missing.goto(url);await expect(missing.getByText('Missing media B.mp4')).toBeVisible();
  await p.evaluate(()=>new Promise(done=>{
    const open=indexedDB.open('motionswift.media.v1',1);open.onsuccess=()=>{
      const db=open.result, tx=db.transaction('files','readwrite');
      tx.objectStore('files').add(window.missingVideo.blob,window.missingVideo.key);
      tx.oncomplete=()=>{db.close();done();};
    };
  }));
  await missing.getByRole('button',{name:'Retry preview'}).click();await videoPixel(missing,0,60);await missing.close();
  const other=await context.newPage();await other.goto(url);await saved(other);
  await rename(p,'Original media');await saved(p);await rename(other,'Concurrent media');
  await expect(other.locator('[data-save]')).toHaveAttribute('data-save','conflict');
  const d=await dialog(other,'Save as separate project');await d.getByRole('button',{name:'Save separate project'}).click();await saved(other);
  assert.notEqual(other.url(),url);assert.equal((await record(p)).name,'Original media');await videoPixel(other,0,60);
  const abandoned=await context.newPage();await abandoned.goto(url);await saved(abandoned);
  await abandoned.evaluate(()=>navigator.locks.request('motionswift.projects.v1',async()=>{
    await new Promise(done=>{const r=indexedDB.open('motionswift.media.v1',1);r.onsuccess=()=>{
      const db=r.result,t=db.transaction('files','readwrite');t.objectStore('files').add(new Blob(['abandoned']),'uncommitted-stage');
      t.oncomplete=()=>{db.close();done();};};});
    window.stageWritten=true;
    await new Promise(()=>{});
  }) && undefined);
  await expect.poll(()=>abandoned.evaluate(()=>window.stageWritten)).toBe(true);
  const picker=await context.newPage();await picker.goto(site+'/video-studio');await abandoned.close();
  await expect.poll(()=>keys(picker)).not.toContain('uncommitted-stage');
  // Queue two actual editor saves behind the same browser lock, then release both callers.
  const racer=await context.newPage();await racer.goto(url);await saved(racer);
  await picker.evaluate(()=>{
    void navigator.locks.request('motionswift.projects.v1',()=>new Promise(done=>{window.resumeSaves=done;}));
  });
  await expect.poll(()=>picker.evaluate(()=>!!window.resumeSaves)).toBe(true);
  await Promise.all([rename(p,'Race A'),rename(racer,'Race B')]);
  await expect.poll(()=>picker.evaluate(async () => {
    const {pending} = await navigator.locks.query();
    return pending.filter(lock => lock.name === 'motionswift.projects.v1').length;
  })).toBe(2);
  await picker.evaluate(()=>window.resumeSaves());
  await expect.poll(async()=>[await p.locator('[data-save]').getAttribute('data-save'),await racer.locator('[data-save]').getAttribute('data-save')].sort()).toEqual(['conflict','saved']);
  assert.ok(['Race A','Race B'].includes((await record(p)).name));
  console.log('Media undo and redo, both quota failures, in-memory playback, retry, collection and conflicting project copies passed');
  return url;
}
