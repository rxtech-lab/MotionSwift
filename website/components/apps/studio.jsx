'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {ArrowLeft,Check,ChevronRight,CircleAlert,Cloud,LoaderCircle,MessageCircleQuestion,PanelLeft,PanelRight,
  Pencil,SlidersHorizontal,Sparkles,Upload,Wand2} from 'lucide-react';
import ChatPanel from '@/components/editor/chat-panel';
import useFlowcyAccount from '@/components/editor/chat-account';
import {ChatTurn,StreamingReply} from '@/components/editor/conversation';
import AssistantMarkdown from '@/components/editor/markdown';
import {Resizer,usePanelLayout} from '@/components/editor/resizer';
import {Dialog} from '@/components/editor/shell';
import {SiteMenu} from '@/components/landing/site-header';
import {useLocale} from '@/components/locale';
import {localizedPath} from '@/lib/i18n/routing.mjs';
import {requestFrameTurn} from '@/lib/editor/video-review.mjs';
import {appTools,assistantMessage,authorPrompt,pendingCall,recentAppHistory,reviewProposal,toolAnswer} from '@/lib/apps/flowcy.mjs';
import {validateDefinition} from '@/lib/apps/definition.mjs';
import {AppSaveConflict,chatTitle,createApp,newChat,openApp,saveApp} from '@/lib/apps/local.mjs';
import {neonApp,yearWrapDefinition} from '@/lib/apps/templates.mjs';
import AppRunner from './runner';

const starters = ['Make neon text I can control.','Build a GitHub year in review video.'];
const api = '/api/apps';
const templates = {blank:() => null,neon:() => neonApp,wrap:() => yearWrapDefinition()};

async function request(path,options) {
  const response = await fetch(api+path,{cache:'no-store',...options});
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(Error(data.error || 'App request failed.'),{status:response.status});
  return data;
}

function StudioStatus({error,children}) {
  const {locale} = useLocale();
  return <div className="ms-editor">
    <header className="ms-toolbar"><a className="ms-back" href={localizedPath(locale,'/app-studio')} aria-label="Back to App Studio" title="Back to App Studio">
      <ArrowLeft size={16} aria-hidden="true"/></a><span className="ms-toolbar-divider"/><span className="ms-toolbar-title">App Studio</span></header>
    <div className="ms-editor-status" role={error ? 'alert' : 'status'}>
      {error ? <CircleAlert size={18} aria-hidden="true"/> : <LoaderCircle className="ms-spin" size={18} aria-hidden="true"/>}
      <p>{children ?? 'Opening app…'}</p>
      {error && <a className="ms-account-action" href={localizedPath(locale,'/app-studio')}>Open App Studio</a>}
    </div>
  </div>;
}

// Opens a local project, creates one from a template, or copies a cloud app to this browser.
export default function AppStudio({appId}) {
  const {locale} = useLocale();
  const [app,setApp] = useState(null);
  const [error,setError] = useState('');
  useEffect(() => {
    const job = new AbortController();
    async function load() {
      const local = openApp(appId);
      if (local) return local;
      const url = new URL(location.href);
      const template = url.searchParams.get('template');
      if (template) {
        const definition = (templates[template] ?? templates.blank)();
        const created = createApp(appId,{definition,name:definition?.title});
        history.replaceState(history.state,'',localizedPath(locale,'/app-studio/'+appId));
        return created;
      }
      let cloud;
      try {cloud = await request('?app='+appId,{signal:job.signal});}
      catch (failure) {
        if (job.signal.aborted) return null;
        throw Error(failure.status === 401 ? 'This app is not saved in this browser. Sign in to open it from your account.'
          : 'This app is not saved in this browser.');
      }
      const definition = cloud.versions?.[0]?.definition;
      return createApp(appId,{definition,name:definition?.title,remoteAppId:appId});
    }
    load().then(value => {if (value && !job.signal.aborted) setApp(value);})
      .catch(failure => {if (!job.signal.aborted) setError(failure.message);});
    return () => job.abort();
  }, [appId,locale]);
  if (!app) return <StudioStatus error={!!error}>{error || undefined}</StudioStatus>;
  return <Workspace initial={app}/>;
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
    {question.header && <p className="ms-app-card-kicker"><MessageCircleQuestion size={13} aria-hidden="true"/>{question.header}</p>}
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

const proposalStatus = result => result?.error ? ['rejected','Invalid']
  : result?.decision === 'Apply' ? ['applied','Applied'] : result?.decision === 'Revise' ? ['revised','Revision requested'] : ['open','Not reviewed'];

// Completed tool calls stay in the transcript as collapsible rows, like Video Studio’s change list.
function ToolCard({part,result,pending,answer,review}) {
  const input = part.input ?? {};
  if (part.toolName === 'review_frame') return <p className="ms-answer">{result?.error || 'Reviewed frame '+input.frame}</p>;
  if (part.toolName === 'ask_question') {
    if (pending) return <Question call={pending} send={answer}/>;
    const question = input.questions?.[0];
    const answers = result?.answers ? Object.values(result.answers).flat() : [];
    return <details className="ms-tool-row ms-app-tool" data-tool="question">
      <summary><ChevronRight className="ms-disclosure" aria-hidden="true"/><MessageCircleQuestion className="ms-tool-icon" aria-hidden="true"/>
        <span>{question?.header || 'Question'}</span>
        {result?.error ? <span className="ms-app-status" data-status="rejected">Invalid</span>
          : result ? <Check className="ms-tool-check" aria-label="Answered"/> : <span className="ms-app-status">Not answered</span>}
      </summary>
      <ul>
        <li>{question?.question}</li>
        {answers.length > 0 && <li className="ms-app-answers">{answers.map(value => <span key={value}>{value}</span>)}</li>}
        {result?.error && <li>{result.error}</li>}
      </ul>
    </details>;
  }
  const [status,label] = pending ? ['pending','Awaiting review'] : proposalStatus(result);
  const app = input.app;
  return <details className="ms-tool-row ms-app-tool" data-tool="proposal" open={pending ? true : undefined}>
    <summary><ChevronRight className="ms-disclosure" aria-hidden="true"/><Wand2 className="ms-tool-icon" aria-hidden="true"/>
      <span className="ms-app-tool-title">{input.name || 'Proposal'}</span>
      <span className="ms-app-status" data-status={status}>{label}</span>
    </summary>
    <ul>
      {typeof app?.description === 'string' && <li>{app.description}</li>}
      {(pending?.review || result?.review) && <li><AssistantMarkdown text={pending?.review || result.review}/></li>}
      {Array.isArray(app?.steps) && <li>{app.steps.length} {app.steps.length === 1 ? 'step' : 'steps'} · {app.seconds}s · {app.scene?.kind === 'github-wrap' ? 'GitHub Year Wrap' : 'Neon'}</li>}
      {result?.error && <li>{result.error}</li>}
    </ul>
    {pending && <div className="ms-app-tool-actions">
      <button type="button" className="ms-primary" aria-label={'Review '+(input.name || 'proposal')} onClick={review}>Review</button>
    </div>}
  </details>;
}

function groupTurns(history) {
  const turns = [];
  for (const message of history) {
    if (message.role === 'user' || !turns.length) turns.push([]);
    turns.at(-1).push(message);
  }
  return turns;
}

function AppTurn({messages,pending,answer,review,children}) {
  const user = messages.find(message => message.role === 'user');
  const results = new Map(messages.filter(message => message.role === 'tool')
    .flatMap(message => message.content).map(part => [part.toolCallId,part.output?.value]));
  return <ChatTurn prompt={user?.content}>
    {messages.map((message,index) => {
      if (message.role !== 'assistant') return null;
      const parts = typeof message.content === 'string' ? [{type:'text',text:message.content}] : message.content;
      return parts.map((part,i) => part.type === 'text' ? part.text.trim() && <AssistantMarkdown key={index+':'+i} text={part.text}/>
        : part.type === 'tool-call' && <ToolCard key={part.toolCallId} part={part} result={results.get(part.toolCallId)}
          pending={pending?.id === part.toolCallId ? pending : null} answer={answer} review={review}/>);
    })}
    {children}
  </ChatTurn>;
}

function relative(time,locale) {
  const minutes = Math.round((time - Date.now())/6e4);
  const format = new Intl.RelativeTimeFormat(locale,{numeric:'auto'});
  return Math.abs(minutes) < 60 ? format.format(minutes,'minute') : Math.abs(minutes) < 1440
    ? format.format(Math.round(minutes/60),'hour') : format.format(Math.round(minutes/1440),'day');
}

function RenameDialog({name,close,rename}) {
  return <Dialog title="Rename app" onClose={close}>
    <form className="ms-app-dialog-stack" onSubmit={event => {
      event.preventDefault();
      const value = new FormData(event.currentTarget).get('name').trim();
      if (value) rename(value);
    }}>
      <label>App name<input name="name" defaultValue={name} maxLength={100} required autoFocus/></label>
      <div className="ms-dialog-actions"><button type="button" onClick={close}>Cancel</button>
        <button type="submit" className="ms-primary">Rename</button></div>
    </form>
  </Dialog>;
}

function SignInDialog({path,close}) {
  return <Dialog title="Sign in to publish" onClose={close}>
    <div className="ms-app-dialog-stack">
      <p>Your app and chats are saved in this browser. Sign in with Flowcy to upload versions, share friend links and publish to Examples.</p>
      <div className="ms-dialog-actions"><button type="button" onClick={close}>Not now</button>
        <a className="ms-account-action ms-primary-link" href={'/api/flowcy/sign-in?returnTo='+encodeURIComponent(path)}>Sign in with Flowcy</a></div>
    </div>
  </Dialog>;
}

function PublishDialog({app,close,uploaded,signedOut,revise}) {
  const {locale} = useLocale();
  const [data,setData] = useState(null);
  const [loading,setLoading] = useState(!!app.remoteAppId);
  const [selected,setSelected] = useState('');
  const [busy,setBusy] = useState(false);
  const [status,setStatus] = useState('');
  const [newLink,setNewLink] = useState(null);
  const remote = data ? app.remoteAppId : null;
  const design = app.definition && JSON.stringify({...app.definition,title:app.name});
  const current = !!design && app.uploaded === design && !!remote;

  const load = useCallback(async signal => {
    if (!app.remoteAppId) return;
    try {setData(await request('?app='+app.remoteAppId,{signal}));}
    catch (error) {
      if (signal?.aborted) return;
      if (error.status === 401) signedOut();
      else if (error.status !== 404) setStatus(error.message);
      setData(null);
    } finally {if (!signal?.aborted) setLoading(false);}
  }, [app.remoteAppId,signedOut]);
  useEffect(() => {
    const job = new AbortController();
    load(job.signal);
    return () => job.abort();
  }, [load]);

  async function run(message,work) {
    setBusy(true);
    setStatus(message);
    try {setStatus(await work() ?? '');}
    catch (error) {
      if (error.status === 401) signedOut();
      setStatus(error.message);
    } finally {setBusy(false);}
  }

  const upload = () => run('Uploading the current design…',async () => {
    const saved = await request('',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({appId:remote ?? undefined,definition:{...app.definition,title:app.name}})});
    uploaded(saved.appId,JSON.stringify(saved.definition));
    setData(await request('?app='+saved.appId));
    setSelected(saved.id);
    return 'Private version uploaded.';
  });

  const manage = (version,action,method,id) => run(action === 'publication' && method === 'POST' ? 'Reviewing the version…' : 'Updating access…',async () => {
    const result = await request('/'+version.id+'/'+action+(id ? '?link='+id : ''),{method});
    if (method === 'POST' && action === 'share') setNewLink({id:result.id,versionId:version.id,
      url:new URL(localizedPath(locale,result.url),location.origin).href});
    if (id && id === newLink?.id) setNewLink(null);
    setData(await request('?app='+remote));
    return result.reason ?? (action === 'publication' && method === 'POST' ? 'Publication '+result.status+'.' : 'Access updated.');
  });

  const versions = data?.versions ?? [];
  const version = versions.find(item => item.id === selected) ?? versions[0];
  // Keep the version in view even when another tab uploads a newer one.
  useEffect(() => {if (!selected && version) setSelected(version.id);}, [selected,version]);
  return <Dialog title="Publish app" onClose={close}>
    <div className="ms-app-dialog-stack ms-app-publish">
      {status && <p className="ms-app-operation" role="status">{busy && <LoaderCircle className="ms-spin" size={14} aria-hidden="true"/>}{status}</p>}
      <section className="ms-app-publish-step">
        <h3><Cloud size={15} aria-hidden="true"/>Upload</h3>
        {!app.definition ? <p>Ask Flowcy for a design before publishing.</p>
          : current ? <p className="ms-app-uploaded"><Check size={14} aria-hidden="true"/>The current design is uploaded.</p>
          : <p>{remote ? 'This browser has changes that are not uploaded yet.' : 'Upload the current design as a private version of “'+app.name+'”.'}</p>}
        {app.definition && !current && <button type="button" className="ms-primary" disabled={busy || loading} onClick={upload}>
          <Upload size={14} aria-hidden="true"/>Upload version</button>}
      </section>
      {loading ? <p role="status">Loading uploaded versions…</p> : version && <section className="ms-app-publish-step">
        <h3>Share and publish</h3>
        <label>Uploaded version<select value={version.id} onChange={event => setSelected(event.target.value)}>
          {versions.map((item,index) => <option key={item.id} value={item.id}>Version {versions.length-index} · {item.definition.title}</option>)}
        </select></label>
        <p>Publication status: {version.status ?? 'private'}</p>
        {version.reason && <p>{version.reason}</p>}
        <div className="ms-app-actions">
          <button type="button" disabled={busy} onClick={() => manage(version,'share','POST')}>Share link</button>
          {version.status === 'rejected' && <button type="button" disabled={busy} onClick={() => revise(version)}>Revise app</button>}
          {['approved','pending'].includes(version.status) && <button type="button" disabled={busy} onClick={() => manage(version,'publication','DELETE')}>Withdraw listing</button>}
          {version.status !== 'approved' && version.status !== 'rejected' &&
            <button type="button" className="ms-primary" disabled={busy} onClick={() => manage(version,'publication','POST')}>
              {version.status === 'pending' ? 'Retry review' : 'Publish to Examples'}</button>}
        </div>
        {version.status === 'approved' && <a className="underline" href={localizedPath(locale,'/apps/'+version.id)}>Open public app</a>}
        {newLink?.versionId === version.id && <label>Friend link<input readOnly value={newLink.url} onFocus={event => event.target.select()}/></label>}
        {data.links.filter(link => link.versionId === version.id).map(link => <div key={link.id} className="ms-app-link">
          <span>Friend link · {link.id.slice(0,8)}</span>
          <button type="button" disabled={busy} onClick={() => manage(version,'share','DELETE',link.id)}>Revoke link</button>
        </div>)}
      </section>}
    </div>
  </Dialog>;
}

function Workspace({initial}) {
  const {locale,site,copy:{flowcy}} = useLocale();
  const [app,setApp] = useState(initial);
  const latest = useRef(initial);
  const [save,setSave] = useState('saved');
  const account = useFlowcyAccount();
  const {model,markSignedOut,refresh} = account;
  const [prompt,setPrompt] = useState('');
  const [stream,setStream] = useState('');
  const [busy,setBusy] = useState(false);
  const [dialog,setDialog] = useState('');
  const [notice,setNotice] = useState('');
  const [sizes,resize,resetSize,hidden,togglePanel] = usePanelLayout();
  const chatJob = useRef(null);
  const reviewSource = useRef(null);
  const path = localizedPath(locale,'/app-studio/'+app.id);
  const draftKey = 'motionswift.app-draft.'+app.id;

  const update = useCallback(change => {
    const current = latest.current;
    const next = change(current);
    if (next === current) return;
    latest.current = next;
    setApp(next);
    try {
      const saved = saveApp(next,current.commit);
      latest.current = saved;
      setApp(saved);
      setSave('saved');
    } catch (error) {
      setSave(error instanceof AppSaveConflict ? 'conflict' : 'error');
      setNotice(error.message);
    }
  }, []);
  const updateChat = useCallback((chatId,change) => update(current => ({...current,
    chats:current.chats.map(chat => chat.id === chatId ? {...change(chat),updatedAt:Date.now()} : chat)})), [update]);

  const showPublishSignIn = useCallback(() => {markSignedOut();setDialog('sign-in');}, [markSignedOut]);
  useEffect(() => {
    try {setPrompt(sessionStorage.getItem(draftKey) || '');} catch {}
    // Another tab edited this app: adopt its copy while this tab is idle.
    const storage = event => {
      if (event.key !== 'motionswift.app.v1.'+latest.current.id || chatJob.current) return;
      const fresh = openApp(latest.current.id);
      if (fresh) {latest.current = fresh;setApp(fresh);setSave('saved');}
    };
    window.addEventListener('storage',storage);
    return () => {chatJob.current?.abort();window.removeEventListener('storage',storage);};
  }, [draftKey]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''),4000);
    return () => clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    const keydown = event => {
      if (event.defaultPrevented || event.isComposing || !(event.metaKey || event.ctrlKey) || event.code !== 'KeyB' || event.shiftKey || event.repeat) return;
      event.preventDefault();
      togglePanel(event.altKey ? 'right' : 'left');
    };
    window.addEventListener('keydown',keydown);
    return () => window.removeEventListener('keydown',keydown);
  }, [togglePanel]);

  const chat = app.chats.find(item => item.id === app.chatId) ?? app.chats[0];

  function changeDraft(value) {
    setPrompt(value);
    try {sessionStorage.setItem(draftKey,value);} catch {}
  }

  async function turn(chatId,history) {
    if (chatJob.current) return;
    const job = new AbortController();
    chatJob.current = job;
    updateChat(chatId,current => ({...current,history,pending:null}));
    setBusy(true);
    setStream('');
    try {
      const active = latest.current.definition;
      const context = active ? '\nCurrent app: '+JSON.stringify(active) : '';
      for (let attempt=0; attempt<3; attempt++) {
        setStream('');
        // Flowcy accepts up to 100 messages. Keep room for the design brief and tool results.
        const recent = recentAppHistory(history,64);
        const instructions = {role:'user',content:authorPrompt+context};
        const result = await requestFrameTurn({messages:[instructions,...recent],
          modelId:model || undefined,tools:appTools,signal:job.signal,onText:setStream},reviewSource.current);
        job.signal.throwIfAborted();
        if (!result.calls.length && !result.message.trim()) throw Error('Flowcy returned an empty reply.');
        const next = [...history,...result.transcript,assistantMessage(result.message,result.calls)];
        let pending;
        try {
          if (result.calls.length > 1) throw Error('Send one action at a time.');
          pending = result.calls.length ? pendingCall(result.calls[0]) : null;
        } catch (error) {
          history = [...next,...result.calls.map(call => toolAnswer(call,
            {error:'Invalid proposal or question. '+error.message.slice(0,1800)}))];
          updateChat(chatId,current => ({...current,pending:null,history}));
          if (attempt === 2) setNotice('Flowcy could not correct the proposal. You can continue in this chat.');
          continue;
        }
        if (pending?.name === 'request_confirmation') {
          setStream(flowcy.reviewingVideo);
          try {pending.review = await reviewProposal(pending.app,history,model,job.signal);}
          catch {job.signal.throwIfAborted();pending.review = flowcy.reviewUnavailable;}
        }
        job.signal.throwIfAborted();
        updateChat(chatId,current => ({...current,history:next,pending}));
        break;
      }
    } catch (error) {
      if (!job.signal.aborted) {
        if (error.detail?.code === 'signed_out') markSignedOut();
        setNotice(error.detail?.code === 'subscription_required' ? 'Flowcy Plus is required to generate apps.' : error.message);
      }
    } finally {
      if (chatJob.current === job) chatJob.current = null;
      setBusy(false);
      setStream('');
      if (!job.signal.aborted) refresh();
    }
  }

  function say(text) {
    if (chat.pending || chatJob.current || account.state !== 'ready') return;
    changeDraft('');
    return turn(chat.id,[...chat.history,{role:'user',content:text}]);
  }

  function answer(value) {
    if (!chat.pending) return;
    turn(chat.id,[...chat.history,toolAnswer(chat.pending,value)]);
  }

  function decide(apply) {
    const call = chat.pending;
    if (!call) return;
    setDialog('');
    const history = [...chat.history,toolAnswer(call,{decision:apply ? 'Apply' : 'Revise',review:call.review})];
    if (!apply) return turn(chat.id,history);
    update(current => ({...current,definition:call.app,name:current.name === 'Untitled app' ? call.app.title : current.name,
      chats:current.chats.map(item => item.id === chat.id ? {...item,history,pending:null,updatedAt:Date.now()} : item)}));
    setNotice('Applied “'+call.title+'”.');
    return turn(chat.id,history);
  }

  function openChat(id) {
    if (chatJob.current) return;
    update(current => {
      if (id) return {...current,chatId:id};
      const fresh = newChat();
      return {...current,chats:[fresh,...current.chats],chatId:fresh.id};
    });
  }

  const pending = chat.pending;
  const proposal = pending?.name === 'request_confirmation' ? pending : null;
  const definition = proposal?.app ?? app.definition;
  const groups = groupTurns(chat.history);
  const turns = groups.map((messages,index) => <AppTurn key={chat.id+':'+index} messages={messages}
    pending={pending} answer={answer} review={() => setDialog('confirm')}>
    {busy && index === groups.length-1 && <StreamingReply text={stream}/>}
  </AppTurn>);
  const chats = app.chats.filter(item => item.history.length).sort((a,b) => b.updatedAt - a.updatedAt).map(item => ({
    id:item.id,title:chatTitle(item),detail:item.history.filter(message => message.role === 'user').length+' messages · '+relative(item.updatedAt,locale),
  }));
  const saveIcon = save === 'saved' ? <Check size={13} aria-hidden="true"/> : <CircleAlert size={13} aria-hidden="true"/>;
  const overlay = proposal && <div className="ms-app-proposal-banner" role="status">
    <Wand2 size={14} aria-hidden="true"/><span>Previewing proposal <strong>{proposal.title}</strong></span>
    <button type="button" className="ms-primary" onClick={() => setDialog('confirm')}>Review proposal</button>
  </div>;

  return <div className="ms-editor ms-app-editor">
    <header className="ms-toolbar">
      <a className="ms-back" href={localizedPath(locale,'/app-studio')} aria-label="Back to App Studio" title="Back to App Studio"><ArrowLeft size={16} aria-hidden="true"/></a>
      <span className="ms-toolbar-divider"/>
      <button className="ms-project-name" aria-label="Rename app" title="Rename app" onClick={() => setDialog('rename')}>
        <span>{app.name}</span><Pencil size={12} aria-hidden="true"/></button>
      <span className="ms-toolbar-meta">{app.definition ? app.definition.seconds+'s · '+app.definition.steps.length+(app.definition.steps.length === 1 ? ' step' : ' steps') : 'Draft'}</span>
      <div className="ms-toolbar-end">
        <span className="ms-save" role="status" data-save={save}>{saveIcon}
          {save === 'saved' ? 'Saved in this browser' : save === 'conflict' ? 'Changed in another tab' : 'Not saved'}</span>
        <button className="ms-tool" aria-label="Controls panel" aria-pressed={!hidden.left} title={(hidden.left ? 'Show' : 'Hide')+' controls (⌘B)'}
          onClick={() => togglePanel('left')}><PanelLeft size={15} aria-hidden="true"/></button>
        <button className="ms-tool" aria-label="Flowcy panel" aria-pressed={!hidden.right} title={(hidden.right ? 'Show' : 'Hide')+' Flowcy (⌘⌥B)'}
          onClick={() => togglePanel('right')}><PanelRight size={15} aria-hidden="true"/></button>
        <button className="ms-primary ms-export-trigger" disabled={account.state === 'loading'}
          onClick={() => setDialog(account.state === 'signed_out' ? 'sign-in' : 'publish')}><Upload size={14} aria-hidden="true"/>Publish</button>
        <SiteMenu locale={locale} copy={site} currentPath={'/app-studio/'+app.id}/>
      </div>
    </header>
    <div className="ms-workspace" data-left={hidden.left ? 'hidden' : 'shown'} data-right={hidden.right ? 'hidden' : 'shown'}
      style={{'--left':sizes.left+'px','--right':sizes.right+'px'}}>
      {definition ? <AppRunner key={JSON.stringify(definition)} definition={definition} studio overlay={overlay} reviewSourceRef={reviewSource}/> : <>
        <aside className="ms-inspector ms-app-controls" aria-label="App controls">
          <header className="ms-panel-head"><SlidersHorizontal size={15} aria-hidden="true"/><h2>Controls</h2></header>
          <div className="ms-panel-scroll"><p className="ms-app-hint">Controls appear here once Flowcy proposes your app.</p></div>
        </aside>
        <section className="ms-center ms-app-center" aria-label="App preview">
          <div className="ms-stage"><div className="ms-app-placeholder"><Sparkles size={22} aria-hidden="true"/>
            <h2>Describe your app to Flowcy</h2>
            <p>Flowcy asks a few design questions, then proposes controls and a video you can preview here.</p></div></div>
        </section>
      </>}
      {!hidden.left && <Resizer edge="left" label="Resize controls" value={sizes.left} onResize={value => resize('left',value)} onReset={() => resetSize('left')}/>}
      {!hidden.right && <Resizer edge="right" label="Resize Flowcy" value={sizes.right} onResize={value => resize('right',value)} onReset={() => resetSize('right')}/>}
      <ChatPanel id="app-studio-chat" chatId={chat.id} chats={chats} onOpenChat={openChat} turns={turns}
        latestPrompt={groups.at(-1)?.[0]} busy={busy} account={account} returnTo={path}
        description={flowcy.describeApp} suggestions={starters}
        pendingMessage={pending && (proposal ? 'Review the proposal to continue.' : 'Answer Flowcy’s question to continue.')}
        composer={{draft:prompt,onDraftChange:changeDraft,onSend:say,onStop:()=>chatJob.current?.abort(),maxLength:3000,promptLabel:flowcy.appPrompt}}/>
    </div>
    {dialog === 'confirm' && proposal && <Dialog title={proposal.title} onClose={() => setDialog('')}>
      <div className="ms-app-dialog-stack">
        <p>{proposal.app.description}</p>
        {proposal.review && <AssistantMarkdown text={proposal.review}/>}
        <p>The preview already shows this version. Apply it to your app, or ask Flowcy to revise it.</p>
        <div className="ms-dialog-actions"><button type="button" onClick={() => decide(false)}>Revise</button>
          <button type="button" className="ms-primary" onClick={() => decide(true)}>Apply</button></div>
      </div>
    </Dialog>}
    {dialog === 'rename' && <RenameDialog name={app.name} close={() => setDialog('')} rename={name => {
      update(current => ({...current,name}));
      setDialog('');
      setNotice('App renamed.');
    }}/>}
    {dialog === 'sign-in' && <SignInDialog path={path} close={() => setDialog('')}/>}
    {dialog === 'publish' && <PublishDialog app={app} close={() => setDialog('')} signedOut={showPublishSignIn}
      uploaded={(remoteAppId,uploaded) => update(current => ({...current,remoteAppId,uploaded}))}
      revise={version => {
        let definition;
        try {definition = validateDefinition(version.definition);} catch {definition = latest.current.definition;}
        update(current => ({...current,definition}));
        setDialog('');
        if (hidden.right) togglePanel('right');
        changeDraft('Revise this app to address the publication feedback: '+version.reason);
      }}/>}
    {notice && !dialog && <div className="ms-notice" role="status">{notice}<button onClick={() => setNotice('')}>Dismiss</button></div>}
  </div>;
}
