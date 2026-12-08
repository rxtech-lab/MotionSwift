'use client';
import {useEffect,useRef,useState} from 'react';
import {Sparkles} from 'lucide-react';
import {Dialog} from '@/components/editor/shell';
import {useLocale} from '@/components/locale';
import {localizedPath} from '@/lib/i18n/routing.mjs';
import {requestToolTurn} from '@/lib/editor/flowcy-tools.mjs';
import {appTools,assistantMessage,authorPrompt,pendingCall,toolAnswer} from '@/lib/apps/flowcy.mjs';
import {validateDefinition} from '@/lib/apps/definition.mjs';
import AppRunner from './runner';

const empty = {history:[],pending:null,active:null};
const starter = 'Make neon text I can control.';
const api = '/api/apps';

async function request(path,options) {
  const response = await fetch(api+path,{cache:'no-store',...options});
  const data = await response.json();
  if (!response.ok) throw Object.assign(Error(data.error || 'App request failed.'),{status:response.status});
  return data;
}

function Question({call,send}) {
  const {question} = call;
  const [selected,setSelected] = useState([]);
  const [custom,setCustom] = useState('');
  return <form className="ms-app-question" onSubmit={event => {
    event.preventDefault();
    const values = custom.trim() ? question.multiSelect ? [...selected,custom.trim()] : [custom.trim()] : selected;
    if (values.length) send({questions:[question],answers:{[question.question]:question.multiSelect ? values : values[0]}});
  }}>
    <fieldset className="ms-app-choices">
      <legend>{question.question}</legend>
      {question.options.map(option => <label key={option.label}>
        <input name="answer" type={question.multiSelect ? 'checkbox' : 'radio'} checked={selected.includes(option.label)}
          onChange={() => {
            if (!question.multiSelect) setCustom('');
            setSelected(value => question.multiSelect ? value.includes(option.label)
              ? value.filter(item => item !== option.label) : [...value,option.label] : [option.label]);
          }}/>
        <span>{option.label}{option.description && <small>{option.description}</small>}</span>
      </label>)}
    </fieldset>
    <label>Custom answer<input maxLength={500} value={custom} onChange={event => {
      setCustom(event.target.value);
      if (!question.multiSelect) setSelected([]);
    }}/></label>
    <button className="ms-primary" type="submit" disabled={!selected.length && !custom.trim()}>Send answer</button>
  </form>;
}

function ManageVersions({data,submit,close,locale,busy,newLink,notice,revise}) {
  const [selected,setSelected] = useState(data.versions[0].id);
  const version = data.versions.find(item => item.id === selected) ?? data.versions[0];
  return <Dialog title="Share and publish" onClose={close}>
    <div className="ms-app-dialog-stack">
      {notice && <p className="ms-app-operation" role="status">{notice}</p>}
      <label>Saved version<select value={version.id} onChange={event => setSelected(event.target.value)}>
        {data.versions.map((item,index) => <option key={item.id} value={item.id}>
          Version {data.versions.length-index} · {item.definition.title}
        </option>)}
      </select></label>
      <p>Publication status: {version.status ?? 'private'}</p>
      {version.reason && <p>{version.reason}</p>}
      <div className="ms-app-actions">
        <button disabled={busy} onClick={() => submit(version,'share','POST')}>Share link</button>
        {version.status === 'rejected' && <button disabled={busy} onClick={() => revise(version)}>Revise app</button>}
        {['approved','pending'].includes(version.status) && <button disabled={busy} onClick={() => submit(version,'publication','DELETE')}>Withdraw listing</button>}
        {version.status !== 'approved' && version.status !== 'rejected' &&
          <button disabled={busy} onClick={() => submit(version,'publication','POST')}>
            {version.status === 'pending' ? 'Retry review' : 'Publish to Examples'}
          </button>}
      </div>
      {version.status === 'approved' && <a className="underline" href={localizedPath(locale,'/apps/'+version.id)}>Open public app</a>}
      {newLink?.versionId === version.id && <label>Friend link<input readOnly value={newLink.url} onFocus={event => event.target.select()}/></label>}
      {data.links.filter(link => link.versionId === version.id).map(link => <div key={link.id} className="ms-app-link">
        <span>Friend link · {link.id.slice(0,8)}</span>
        <button disabled={busy} onClick={() => submit(version,'share','DELETE',link.id)}>Revoke link</button>
      </div>)}
    </div>
  </Dialog>;
}

export default function AppStudio({appId}) {
  const {locale} = useLocale();
  const path = localizedPath(locale,'/app-studio'+(appId ? '/'+appId : ''));
  const storage = 'motionswift:app-studio:'+path;
  const [state,setState] = useState(empty);
  const [loaded,setLoaded] = useState(false);
  const [account,setAccount] = useState('loading');
  const [data,setData] = useState(null);
  const [models,setModels] = useState([]);
  const [model,setModel] = useState('');
  const [prompt,setPrompt] = useState('');
  const [stream,setStream] = useState('');
  const [busy,setBusy] = useState(false);
  const [saving,setSaving] = useState(false);
  const [dialog,setDialog] = useState('');
  const [notice,setNotice] = useState('');
  const [newLink,setNewLink] = useState(null);
  const chat = useRef(null);

  function persist(next) {
    setState(next);
    try {sessionStorage.setItem(storage,JSON.stringify({ownerKey:data?.ownerKey,...next}));} catch {}
  }

  useEffect(() => {
    const job = new AbortController();
    let recovered;
    try {
      const local = JSON.parse(sessionStorage.getItem(storage));
      if (local && Array.isArray(local.history)) recovered = {...local,active:local.active && validateDefinition(local.active)};
    } catch {}
    async function load() {
      try {
        const result = await request(appId ? '?app='+appId : '',{signal:job.signal});
        if (job.signal.aborted) return;
        setData(result);
        setAccount('ready');
        const active = result.versions?.[0]?.definition ?? null;
        setState(recovered?.ownerKey === result.ownerKey ? recovered : {...empty,active});
      } catch (error) {
        if (job.signal.aborted) return;
        setAccount(error.status === 401 ? 'signed-out' : 'unavailable');
        if (error.status !== 401) setNotice(error.message);
      } finally {
        if (!job.signal.aborted) setLoaded(true);
      }
    }
    load();
    fetch('/api/v1/agent/models',{signal:job.signal,cache:'no-store'}).then(response => response.ok ? response.json() : null)
      .then(data => {
        if (!job.signal.aborted && data?.models?.length) {
          setModels(data.models);
          setModel(data.models[0].id);
        }
      }).catch(() => {});
    return () => {job.abort();chat.current?.abort();};
  }, [appId,storage]);

  async function turn(next) {
    if (chat.current) return;
    const job = new AbortController();
    chat.current = job;
    persist(next);
    setBusy(true);
    setStream('');
    setNotice('');
    try {
      const current = next.active ? '\nCurrent app: '+JSON.stringify(next.active) : '';
      const result = await requestToolTurn({
        messages:[{role:'system',content:authorPrompt+current},...next.history],
        modelId:model || undefined,tools:appTools,signal:job.signal,onText:setStream,
      });
      const history = [...next.history,assistantMessage(result.message,result.calls)];
      try {
        if (result.calls.length > 1) throw Error('Flowcy sent several actions at once. Ask it to try one at a time.');
        persist({...next,history,pending:result.calls.length ? pendingCall(result.calls[0]) : null});
      } catch (error) {
        persist({...next,pending:null,history:[...history,...result.calls.map(call => toolAnswer(call,
          {error:'Invalid proposal or question. '+error.message}))]});
        setNotice('Flowcy sent an invalid change. Your current preview is still available.');
      }
    } catch (error) {
      if (!job.signal.aborted) {
        if (error.detail?.code === 'signed_out') setAccount('signed-out');
        setNotice(error.detail?.code === 'subscription_required' ? 'Flowcy Plus is required to generate apps.' : error.message);
      }
    } finally {
      if (chat.current === job) chat.current = null;
      if (!job.signal.aborted) {setBusy(false);setStream('');}
    }
  }

  function say(text) {
    if (!text.trim() || state.pending || busy) return;
    setPrompt('');
    turn({...state,history:[...state.history,{role:'user',content:text.trim()}]});
  }

  function answer(value) {
    if (!state.pending) return;
    turn({...state,pending:null,history:[...state.history,toolAnswer(state.pending,value)]});
  }

  function confirm(apply) {
    const call = state.pending;
    const next = {...state,pending:null,active:apply ? call.app : state.active,
      history:[...state.history,toolAnswer(call,{decision:apply ? 'Apply' : 'Revise'})]};
    setDialog('');
    if (apply) persist(next);
    else turn(next);
  }

  async function save(event) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setNotice('');
    try {
      const title = new FormData(event.currentTarget).get('title');
      const saved = await request('',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({appId,definition:{...state.active,title}})});
      const next = {...state,active:saved.definition};
      if (!appId) {
        const target = localizedPath(locale,'/app-studio/'+saved.appId);
        try {sessionStorage.setItem('motionswift:app-studio:'+target,JSON.stringify({ownerKey:data?.ownerKey,...next}));} catch {}
        try {sessionStorage.removeItem(storage);} catch {}
        location.assign(target);
      } else {
        persist(next);
        setData(await request('?app='+appId));
        setDialog('');
        setNotice('Private version saved.');
      }
    } catch (error) {
      if (error.status === 401) setAccount('signed-out');
      setNotice(error.message);
    } finally {setSaving(false);}
  }

  async function manage(version,action,method,id) {
    setSaving(true);
    const working = action === 'publication' && method === 'POST';
    setNotice(working ? 'Reviewing the saved version…' : 'Updating access…');
    try {
      const result = await request('/'+version.id+'/'+action+(id ? '?link='+id : ''),{method});
      if (method === 'POST' && action === 'share') setNewLink({id:result.id,versionId:version.id,
        url:new URL(localizedPath(locale,result.url),location.origin).href});
      if (id && id === newLink?.id) setNewLink(null);
      setData(await request('?app='+appId));
      setNotice(result.reason ?? (working ? 'Publication '+result.status+'.' : 'Access updated.'));
    } catch (error) {setNotice(error.message);}
    finally {setSaving(false);}
  }

  const pending = state.pending;
  const proposal = pending?.name === 'request_confirmation' ? pending : null;
  const definition = proposal?.app ?? state.active;
  return <main className="ms-studio ms-app-workspace">
    <header className="ms-app-heading">
      <div><p className="ms-app-step">MotionSwift</p><h1>App Studio</h1></div>
      <div className="ms-app-actions">
        {appId && <a href={localizedPath(locale,'/app-studio')}>My apps</a>}
        {!appId && <a href={localizedPath(locale,'/examples')}>Examples</a>}
        {account === 'signed-out' && <a className="ms-account-action" href={'/api/flowcy/sign-in?returnTo='+encodeURIComponent(path)}>Sign in with Flowcy</a>}
        {account === 'ready' && state.active && <button className="ms-primary" disabled={!!pending || busy} onClick={() => {setNotice('');setDialog('save');}}>Save privately</button>}
        {data?.versions?.length > 0 && <button onClick={() => {setNotice('');setDialog('manage');}}>Share and publish</button>}
      </div>
    </header>
    {data?.apps?.length > 0 && <details className="ms-app-saved"><summary>My apps</summary>
      <ul>{data.apps.map(app => <li key={app.appId}><a href={localizedPath(locale,'/app-studio/'+app.appId)}>{app.definition.title}</a></li>)}</ul>
    </details>}
    <div className="ms-app-author">
      <section className="ms-app-panel ms-app-chat" aria-label="Flowcy conversation">
        <h2><Sparkles size={17} aria-hidden="true"/> Flowcy</h2>
        {!state.history.length && <p>Describe the video you want to create and what visitors should be able to change.</p>}
        {!state.history.length && account === 'ready' && <button onClick={() => say(starter)}>{starter}</button>}
        <div className="ms-app-transcript" aria-live="polite">
          {state.history.map((message,index) => {
            const text = typeof message.content === 'string' ? message.content
              : message.content.filter(part => part.type === 'text').map(part => part.text).join('');
            return text && <p key={index} className={message.role === 'user' ? 'ms-app-user' : ''}>{text}</p>;
          })}
          {stream && <p>{stream}</p>}
        </div>
        {pending?.name === 'ask_question' && <Question key={pending.id} call={pending} send={answer}/>}
        {proposal && <div className="ms-app-proposal">
          <h3>{proposal.title}</h3><button className="ms-primary" onClick={() => setDialog('confirm')}>Review proposal</button>
        </div>}
        {!pending && loaded && account === 'ready' && <form onSubmit={event => {event.preventDefault();say(prompt);}}>
          <label>Describe your app<textarea rows={3} maxLength={3000} value={prompt} onChange={event => setPrompt(event.target.value)}/></label>
          {models.length > 1 && <label>Model<select value={model} onChange={event => setModel(event.target.value)}>
            {models.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select></label>}
          <button type="submit" className="ms-primary" disabled={!prompt.trim() || busy}>{busy ? 'Flowcy is working…' : 'Send'}</button>
        </form>}
      </section>
      {definition ? <AppRunner key={JSON.stringify(definition)} definition={definition}/>
        : <div className="ms-app-stage ms-app-empty">Your app controls and video preview will appear here.</div>}
    </div>
    {dialog === 'confirm' && proposal && <Dialog title={proposal.title} onClose={() => setDialog('')}>
      <p>Apply this version to your app?</p>
      <div className="ms-app-actions"><button onClick={() => confirm(false)}>Revise</button>
        <button className="ms-primary" onClick={() => confirm(true)}>Apply</button></div>
    </Dialog>}
    {dialog === 'save' && <Dialog title="Save privately" onClose={() => setDialog('')}>
      <form onSubmit={save}>{(notice || saving) && <p className="ms-app-operation" role="status">{notice || 'Saving the private version…'}</p>}<label>App name<input name="title" defaultValue={state.active.title} maxLength={100} required/></label>
        <button className="ms-primary" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save version'}</button>
      </form>
    </Dialog>}
    {dialog === 'manage' && data?.versions?.length > 0 &&
      <ManageVersions data={data} submit={manage} close={() => setDialog('')} locale={locale} newLink={newLink} busy={saving} notice={notice}
        revise={version => {
          persist({...empty,active:version.definition});
          setDialog('');
          setNotice('');
          setPrompt('Revise this app to address the publication feedback: '+version.reason);
        }}/>}
    {notice && !dialog && <div className="ms-notice" role="status">{notice}<button onClick={() => setNotice('')}>Dismiss</button></div>}
  </main>;
}
