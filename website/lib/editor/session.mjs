import {createProject, totalFrames} from '@motionswift/wasm';
import {createShowcaseProject, showcaseExamples} from './showcase.mjs';
import {applyOperations} from './edits.mjs';
import {addableProperties, builtinPropertyDefault, layerProperties, propertyValue} from './properties.mjs';
import {withCameraKey} from './showcase-frame.mjs';
import {openProject, readAsset, saveProject, SaveConflict} from './storage.mjs';

const SAVE_DELAY_MS = 3000;
const HISTORY_LIMIT = 80;

export class EditorSession {
  #saveTimer = null;

  constructor(snapshot, blobs, commit) {
    const {chatId='', previousChats=[], conversation, receipts, lastToolTurn, ...project}=snapshot;
    this.project = project;
    this.repaired = false;
    const frames = totalFrames(project);
    const head = project.playhead;
    // Older or hand-edited saves can carry a missing, fractional or out-of-range playhead.
    if (!Number.isInteger(head) || head < 0 || (frames > 0 && head > frames - 1)) {
      const safe = Number.isFinite(head) ? Math.round(head) : 0;
      this.project = {...project,playhead:Math.max(0,Math.min(Math.max(frames-1,0),safe))};
      this.repaired = true;
    }
    this.blobs = blobs;
    this.commit = commit;
    this.status = commit ? 'saved' : 'saving';
    this.history = [];
    this.redoHistory = [];
    this.listeners = new Set();
    this.pending = null;
    this.writing = null;
    this.receipts = new Map(receipts);
    this.chatId = chatId;
    this.previousChats = previousChats;
    this.conversation = conversation ?? (lastToolTurn ? [{messages:lastToolTurn}] : []);
  }
  subscribe = listener => { this.listeners.add(listener); return () => this.listeners.delete(listener); };
  resolveAsset = async id => {
    if (!this.blobs.has(id)) {
      const blob = await readAsset(this.project.id,id);
      if (blob) this.blobs.set(id,blob);
    }
    return this.blobs.get(id);
  };
  changed() { for (const notify of this.listeners) notify(); }
  get hasPendingSave() {
    return !['error','conflict'].includes(this.status) && Boolean(this.pending || this.writing);
  }
  static async open(id, example) {
    const saved = await openProject(id);
    if (saved) {
      const session = new EditorSession(saved.project,saved.blobs,saved.project.commit);
      if (session.repaired) session.schedule({playheadOnly:true});
      return session;
    }
    if (!example) throw Error('This device has no saved copy of that project.');
    const showcase = showcaseExamples.find(item => item.id === example);
    const project = showcase ? await createShowcaseProject(showcase, id) : createProject(example, id);
    const session = new EditorSession(project,new Map(),null);
    session.schedule({immediate:true});
    return session;
  }
  accept(next) {
    this.history.push(this.project);
    if (this.history.length > HISTORY_LIMIT) this.history.shift();
    this.redoHistory.length = 0;
    this.project = next;
    this.schedule();
  }
  edit(ops) { this.accept(applyOperations(this.project,ops)); }
  changeCameraKey(sceneId, layerId, frame, pose) {
    const next = structuredClone(this.project);
    const layer = next.scenes.find(scene => scene.id === sceneId)?.layers.find(layer => layer.id === layerId);
    if (layer?.kind !== 'composition' || !Number.isInteger(frame) || frame < 0 || frame >= layer.duration) {
      throw Error('The camera is no longer visible at this frame');
    }
    if (pose) {
      const {position,target,fov,roll} = pose;
      const vector = values => Array.isArray(values) && values.length === 3 && values.every(Number.isFinite);
      if (!vector(position) || !vector(target) || !(fov > 0 && fov < 180) || !Number.isFinite(roll)) {
        throw Error('Enter a valid camera position, target and field of view');
      }
      const distance = Math.hypot(...position.map((component,axis) => component - target[axis]));
      if (!Number.isFinite(distance) || distance < 0.001) throw Error('Choose a target away from the camera position');
    } else if (!layer.cameraKeys?.some(key => key.frame === frame)) return false;
    const keys = withCameraKey(layer.cameraKeys, frame, pose);
    if (keys.length) layer.cameraKeys = keys;
    else delete layer.cameraKeys;
    next.revision++;
    this.accept(next);
    return true;
  }
  changeLayerProperty(sceneId, layerId, key, draft) {
    const next = structuredClone(this.project);
    const scene = next.scenes.find(item => item.id === sceneId);
    const layer = scene?.layers.find(item => item.id === layerId);
    if (!layer) throw Error('This layer is no longer in the scene');
    const removing = draft === null;
    const existing = layerProperties(scene, layer).find(item => item.key === key);
    const property = existing ?? (!removing && addableProperties(scene, layer).find(item => item.key === key));
    if (!property?.control || (property.kind && property.kind !== 'static')) throw Error('This property is controlled by code');
    const value = removing ? null : propertyValue(property, draft.input, draft.unit);
    if (!removing && value === existing?.value) return false;
    if (layer.binding) {
      scene.styleOverrides ??= {};
      (scene.styleOverrides[layer.stamp] ??= {})[key] = value;
    } else if (removing) {
      // The renderer needs concrete geometry and colours for built-in layers.
      layer[key] = builtinPropertyDefault(next, scene, layer, key);
      (layer.removedProperties ??= []).push(key);
    } else {
      layer[key] = value;
      if (layer.removedProperties) {
        layer.removedProperties = layer.removedProperties.filter(removed => removed !== key);
        if (!layer.removedProperties.length) delete layer.removedProperties;
      }
    }
    next.revision++;
    this.accept(next);
    return true;
  }
  openChat(id, hasDraft) {
    const chat = id === null ? {id:crypto.randomUUID(), conversation:[]} : this.previousChats.find(item => item.id === id);
    if (!chat) return;
    const previous = this.previousChats.filter(item => item.id !== chat.id);
    if (this.conversation.length || hasDraft) {
      previous.unshift({id:this.chatId, conversation:this.conversation, receipts:[...this.receipts]});
    }
    this.previousChats = previous;
    this.chatId = chat.id;
    this.conversation = chat.conversation;
    this.receipts = new Map(chat.receipts);
    this.schedule();
  }
  finishTurn(messages, appliedIds, next, usage) {
    const turns = [...this.conversation, {messages, appliedIds, usage}].slice(-32);
    while (turns.length > 1 && JSON.stringify(turns).length > 180000) turns.shift();
    this.conversation = turns;
    if (next) this.accept(next);
    else this.schedule();
  }
  rename(name) {
    if (!name.trim() || name.length > 100) throw Error('Enter a project name of 1–100 characters');
    this.accept({...this.project,name:name.trim(),revision:this.project.revision+1});
  }
  undo() { return this.#restoreHistory(this.history,this.redoHistory); }
  redo() { return this.#restoreHistory(this.redoHistory,this.history); }
  #restoreHistory(source,destination) {
    const snapshot = source.at(-1);
    if (!snapshot) return false;
    const {playhead,revision} = this.project;
    const lastFrame = Math.max(0,totalFrames(snapshot)-1);
    source.pop();
    destination.push(this.project);
    this.project = {...snapshot,playhead:Math.min(playhead,lastFrame),revision:revision+1};
    this.schedule();
    return true;
  }
  seek(frame) {
    if (!Number.isFinite(frame)) return;
    const playhead = Math.max(0,Math.min(totalFrames(this.project)-1,Math.round(frame)));
    if (playhead === this.project.playhead) return;
    this.project = {...this.project,playhead};
    this.schedule({playheadOnly:true});
  }
  importVideo(sceneId, file, replaceId) {
    const next = structuredClone(this.project);
    const scene = next.scenes.find(s => s.id === sceneId);
    if (!scene || !file || !file.type.startsWith('video/')) throw Error('Choose a video file');
    const asset = {id:crypto.randomUUID(),name:file.name,type:file.type};
    let layer = scene.layers.find(l => l.id === replaceId);
    if (replaceId && layer?.kind !== 'video') throw Error('Choose a video layer');
    if (!layer) {
      if (scene.layers.length >= 128) throw Error('Scene layer limit reached');
      layer = {id:crypto.randomUUID(),kind:'video',x:0,y:0,width:next.width,height:next.height,
        from:0,duration:scene.duration,expressions:{}};
      scene.layers.push(layer);
    }
    Object.assign(layer,{name:file.name,assetId:asset.id});
    const used = new Set(next.scenes.flatMap(s => s.layers.map(l => l.assetId)));
    next.assets = [...next.assets.filter(a => used.has(a.id)),asset];
    this.blobs.set(asset.id,file);
    next.revision++;
    this.accept(next);
  }
  schedule({immediate = false, playheadOnly = false} = {}) {
    const snapshot = {...this.project,receipts:[...this.receipts],chatId:this.chatId,
      conversation:this.conversation,previousChats:this.previousChats};
    const projectChanged = !playheadOnly || this.pending?.projectChanged === true;
    this.pending = {snapshot,projectChanged};
    if (this.hasPendingSave) {
      if (projectChanged) this.status = 'saving';
      if (immediate) void this.flush();
      else {
        clearTimeout(this.#saveTimer);
        this.#saveTimer = setTimeout(() => this.flush(), SAVE_DELAY_MS);
      }
    }
    this.changed();
  }
  flush() {
    clearTimeout(this.#saveTimer);
    this.#saveTimer = null;
    if (this.writing) return this.writing;
    if (!this.hasPendingSave) return;
    this.writing = Promise.resolve().then(() => this.#writePending());
    return this.writing;
  }
  async #writePending() {
    try {
      // Edits made during a write get their own debounce window.
      while (this.pending && this.#saveTimer === null) {
        const {snapshot,projectChanged} = this.pending;
        this.pending = null;
        try {
          const saved = await saveProject(snapshot,this.commit,this.blobs);
          this.commit = saved.commit;
        } catch (error) {
          if (!projectChanged) continue;
          clearTimeout(this.#saveTimer);
          this.#saveTimer = null;
          this.status = error instanceof SaveConflict ? 'conflict' : 'error';
          this.error = error.name === 'QuotaExceededError' ? 'Device storage is full. Your edit is still available here.' : error.message;
          return;
        }
        if (projectChanged && !this.pending?.projectChanged) {
          this.status = 'saved';
          this.changed();
        }
      }
      if (this.pending) return;
      const retained = new Set([...this.history,...this.redoHistory,this.project].flatMap(p => p.assets.map(a => a.id)));
      for (const key of this.blobs.keys()) if (!retained.has(key)) this.blobs.delete(key);
    } finally { this.writing = null; this.changed(); }
  }
  retry() { this.status = 'saving'; this.schedule({immediate:true}); }
  saveCopy() {
    if (this.writing) throw Error('Wait for the current save');
    this.project = {...this.project,id:crypto.randomUUID(),name:this.project.name.slice(0,93) + ' (copy)'};
    this.commit = null;
    this.history = [];
    this.redoHistory = [];
    this.retry();
  }
}
