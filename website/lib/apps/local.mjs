// App Studio projects live in this browser, like Video Studio projects. Each project keeps its
// design, its Flowcy chats (including tool calls, questions and answers) and its cloud link.
import {validateDefinition} from './definition.mjs';
import {pendingCall,recentAppHistory} from './flowcy.mjs';

const prefix = 'motionswift.app.v1.';
const maxChats = 20;
const maxMessages = 200;

export class AppSaveConflict extends Error {
  constructor() { super('Another tab changed this app. Reload to see the latest version.'); }
}

function read(id) {
  const value = localStorage.getItem(prefix + id);
  return value ? JSON.parse(value) : null;
}

function safeDefinition(value) {
  try { return value ? validateDefinition(value) : null; } catch { return null; }
}

function safePending(value) {
  try { return value ? pendingCall(value) : null; } catch { return null; }
}

export const newChat = () => ({id:crypto.randomUUID(),history:[],pending:null,updatedAt:Date.now()});

export function chatTitle(chat) {
  const first = chat.history.find(message => message.role === 'user')?.content;
  return typeof first === 'string' && first.trim() ? first.trim().slice(0,80) : null;
}

// Normalize a stored record. Invalid designs or proposals never prevent opening a project.
function hydrate(raw) {
  if (!raw || typeof raw.id !== 'string') return null;
  const chats = (Array.isArray(raw.chats) ? raw.chats : []).filter(chat => chat && Array.isArray(chat.history))
    .map(chat => ({id:String(chat.id),history:chat.history,pending:safePending(chat.pending),updatedAt:chat.updatedAt ?? 0}));
  if (!chats.length) chats.push(newChat());
  const chatId = chats.some(chat => chat.id === raw.chatId) ? raw.chatId : chats[0].id;
  return {id:raw.id,name:typeof raw.name === 'string' && raw.name.trim() ? raw.name : 'Untitled app',
    definition:safeDefinition(raw.definition),chats,chatId,remoteAppId:raw.remoteAppId ?? null,
    uploaded:raw.uploaded ?? null,createdAt:raw.createdAt ?? 0,updatedAt:raw.updatedAt ?? 0,commit:raw.commit ?? null};
}

export function listApps() {
  const result = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key?.startsWith(prefix)) continue;
    try {
      const app = hydrate(JSON.parse(localStorage.getItem(key)));
      if (app) result.push(app);
    } catch {}
  }
  return result.sort((a,b) => b.updatedAt - a.updatedAt || a.name.localeCompare(b.name));
}

export const openApp = id => hydrate(read(id));

export function createApp(id,{name,definition=null,remoteAppId=null}) {
  if (read(id)) return openApp(id);
  const chat = newChat();
  return saveApp({id,name:name || definition?.title || 'Untitled app',definition,chats:[chat],chatId:chat.id,
    remoteAppId,uploaded:remoteAppId && definition ? JSON.stringify(definition) : null,createdAt:Date.now()},null);
}

// `expected` is the commit this tab last read; another tab's write makes it stale.
export function saveApp(app,expected) {
  const current = read(app.id);
  if ((current?.commit ?? null) !== expected) throw new AppSaveConflict();
  const chats = [...app.chats].sort((a,b) => (b.id === app.chatId) - (a.id === app.chatId) || b.updatedAt - a.updatedAt)
    .filter((chat,index) => index === 0 || chat.history.length).slice(0,maxChats)
    .map(chat => ({...chat,history:recentAppHistory(chat.history,maxMessages)}));
  const saved = {...app,chats,commit:crypto.randomUUID(),updatedAt:Date.now()};
  localStorage.setItem(prefix + app.id,JSON.stringify(saved));
  return saved;
}

export function deleteApp(id) {
  localStorage.removeItem(prefix + id);
}

export const isAppKey = key => key === null || key.startsWith(prefix);
