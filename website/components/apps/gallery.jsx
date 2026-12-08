'use client';
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {ArrowUpRight,Clock,Cloud,FolderOpen,Globe,Layers,MessageSquare,Plus,Search,Sparkles,Trash2} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Dialog} from '@/components/editor/shell';
import {useLocale} from '@/components/locale';
import {localizedPath} from '@/lib/i18n/routing.mjs';
import {appProject,initialAnswers} from '@/lib/apps/definition.mjs';
import {deleteApp,isAppKey,listApps} from '@/lib/apps/local.mjs';
import {drawApp} from '@/lib/apps/templates.mjs';

export const appTemplates = [
  {id:'blank',title:'Blank app',detail:'Describe it to Flowcy'},
  {id:'neon',title:'Neon Sign',detail:'Editable glowing title card'},
  {id:'wrap',title:'GitHub Year Wrap',detail:'Lookups, steps and orientation'},
];
const units = [['year',31536e6],['month',2592e6],['week',6048e5],['day',864e5],['hour',36e5],['minute',6e4]];

function edited(time,locale) {
  if (!time) return null;
  const delta = time - Date.now();
  const [unit,size] = units.find(([,ms]) => Math.abs(delta) >= ms) ?? ['minute',6e4];
  return 'Edited ' + new Intl.RelativeTimeFormat(locale,{numeric:'auto'}).format(Math.round(delta/size),unit);
}

export function AppThumb({definition,name}) {
  const canvas = useRef(null);
  const project = useMemo(() => definition && appProject(definition,initialAnswers(definition)),[definition]);
  useEffect(() => {
    if (project) drawApp(canvas.current,project,{},Math.floor(project.frames*.3));
  }, [project]);
  if (!project) return <div className="ms-app-thumb ms-app-thumb-empty"><Sparkles aria-hidden="true"/></div>;
  return <div className="ms-app-thumb">
    <canvas ref={canvas} width={project.width} height={project.height} aria-hidden="true"/>
    {project.values.kind === 'github-wrap' && <span>{name}</span>}
  </div>;
}

function TemplateThumb({id}) {
  if (id === 'blank') return <span className="ms-new-thumb grid place-items-center">
    <span className="grid size-10 place-items-center rounded-full bg-primary text-primary-foreground transition-transform group-hover:scale-110">
      <Plus className="size-5" aria-hidden="true"/></span></span>;
  return <span className="ms-new-thumb ms-app-template-thumb" data-template={id}>{id === 'neon' ? 'OPEN' : '2025'}</span>;
}

function AppCard({app,onDelete}) {
  const {locale} = useLocale();
  const steps = app.definition?.steps.length ?? 0;
  const messages = app.chats.reduce((sum,chat) => sum + chat.history.filter(message => message.role === 'user').length,0);
  return <article className="group relative overflow-hidden rounded-xl border bg-card transition-colors hover:border-brand focus-within:border-brand">
    <a href={localizedPath(locale,'/app-studio/'+app.id)} className="block" aria-label={'Open '+app.name}>
      <div className="relative aspect-video overflow-hidden bg-black"><AppThumb definition={app.definition} name={app.name}/>
        {app.remoteAppId && <span className="ms-app-badge"><Cloud className="size-3" aria-hidden="true"/>Uploaded</span>}</div>
      <div className="grid gap-1.5 p-3.5 pr-12">
        <h3 className="truncate text-[15px] font-medium tracking-tight">{app.name}</h3>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1"><Layers className="size-3" aria-hidden="true"/>{steps ? steps+(steps === 1 ? ' step' : ' steps') : 'No design yet'}</span>
          <span className="inline-flex items-center gap-1"><MessageSquare className="size-3" aria-hidden="true"/>{messages+(messages === 1 ? ' message' : ' messages')}</span>
        </p>
        {app.updatedAt > 0 && <p className="inline-flex items-center gap-1 text-xs text-muted-foreground"><Clock className="size-3" aria-hidden="true"/>{edited(app.updatedAt,locale)}</p>}
      </div>
    </a>
    <Button variant="ghost" size="icon-sm" className="absolute right-2 bottom-2.5 text-muted-foreground hover:text-destructive"
      onClick={() => onDelete(app)} aria-label={'Delete '+app.name} title="Delete app"><Trash2/></Button>
  </article>;
}

function Section({id,title,count,description,actions,children}) {
  return <section aria-labelledby={id} className="ms-gallery-section">
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="grid gap-1">
        <h2 id={id} className="flex items-center gap-2">{title}
          {count != null && <span className="rounded-full border px-2 py-0.5 font-mono text-[11px] font-normal tracking-normal text-muted-foreground">{count}</span>}</h2>
        {description && <p className="text-sm">{description}</p>}
      </div>
      {actions}
    </div>
    {children}
  </section>;
}

export default function AppGallery() {
  const {locale} = useLocale();
  const [apps,setApps] = useState(null);
  const [cloud,setCloud] = useState(null);
  const [query,setQuery] = useState('');
  const [deleting,setDeleting] = useState(null);
  const [notice,setNotice] = useState('');
  const refresh = useCallback(() => {
    try {setApps(listApps());} catch (error) {setApps([]);setNotice(error.message);}
  }, []);
  useEffect(() => {
    refresh();
    const focus = () => refresh();
    const storage = event => {if (isAppKey(event.key)) refresh();};
    window.addEventListener('focus',focus);
    window.addEventListener('storage',storage);
    const job = new AbortController();
    fetch('/api/apps',{cache:'no-store',signal:job.signal}).then(response => response.ok ? response.json() : null)
      .then(data => {if (data?.apps) setCloud(data.apps);}).catch(() => {});
    return () => {job.abort();window.removeEventListener('focus',focus);window.removeEventListener('storage',storage);};
  }, [refresh]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''),2600);
    return () => clearTimeout(timer);
  }, [notice]);

  const create = template => location.assign(localizedPath(locale,'/app-studio/'+crypto.randomUUID()+'?template='+template));
  const visible = (apps ?? []).filter(app => !query.trim() || app.name.toLowerCase().includes(query.trim().toLowerCase()));
  const local = new Set((apps ?? []).flatMap(app => [app.id,app.remoteAppId]));
  const remote = (cloud ?? []).filter(version => !local.has(version.appId));

  return <div className="ms-gallery">
    <div className="ms-library grid gap-14">
      <header className="flex flex-wrap items-end justify-between gap-5">
        <div className="grid gap-3"><p className="ms-kicker">MotionSwift Studio</p><h1>App Studio</h1>
          <p>Design interactive video apps with Flowcy. Apps and chats are saved in this browser; sign in only to publish.</p></div>
        <nav aria-label="App Studio sections" className="flex gap-1 rounded-lg border bg-card p-1 text-sm">
          {[['new','New'],['apps','Your apps'],...(remote.length ? [['cloud','Cloud']] : [])].map(([id,label]) =>
            <a key={id} href={'#'+id+'-heading'} className="rounded-md px-3 py-1.5 text-muted-foreground hover:bg-accent hover:text-foreground">{label}</a>)}
          <a href={localizedPath(locale,'/examples')} className="inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-muted-foreground hover:bg-accent hover:text-foreground">
            <Globe className="size-3.5" aria-hidden="true"/>Examples</a>
        </nav>
      </header>

      <Section id="new-heading" title="New app">
        <div className="grid gap-4 sm:grid-cols-3">
          {appTemplates.map(item => <button key={item.id} className={'ms-new-tile group'+(item.id === 'blank' ? ' ms-blank' : '')}
            onClick={() => create(item.id)} aria-label={'New '+item.title}>
            <TemplateThumb id={item.id}/>
            <span className="flex flex-1 items-center justify-between gap-2 text-left">
              <span className="grid gap-0.5"><strong className="text-[15px] font-medium">{item.title}</strong>
                <span className="text-xs text-muted-foreground">{item.detail}</span></span>
              {item.id !== 'blank' && <ArrowUpRight className="size-4 text-muted-foreground group-hover:text-brand" aria-hidden="true"/>}
            </span>
          </button>)}
        </div>
      </Section>

      <Section id="apps-heading" title="Your apps" count={apps?.length} description="Stored in this browser with their Flowcy chats."
        actions={apps?.length > 3 && <label className="relative block w-full sm:w-64">
          <span className="sr-only">Search apps</span>
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true"/>
          <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search apps" style={{paddingLeft:32}}/>
        </label>}>
        {apps === null ? <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-busy="true">
            {[0,1,2,3].map(i => <div key={i} className="aspect-[4/3] animate-pulse rounded-xl border bg-card"/>)}</div>
          : apps.length === 0 ? <div className="grid justify-items-center gap-3 rounded-xl border border-dashed bg-card/50 px-6 py-12 text-center">
            <FolderOpen className="size-8 text-muted-foreground" aria-hidden="true"/>
            <h3>No apps yet</h3>
            <p className="ms-empty-copy max-w-sm text-sm">Start from a template or a blank app. Everything stays on this device until you publish.</p>
          </div>
          : visible.length === 0 ? <p className="rounded-xl border border-dashed px-6 py-10 text-center text-sm">No apps match “{query}”.</p>
          : <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {visible.map(app => <AppCard key={app.id} app={app} onDelete={setDeleting}/>)}</div>}
      </Section>

      {remote.length > 0 && <Section id="cloud-heading" title="Cloud apps" count={remote.length}
        description="Apps uploaded from another browser. Open one to copy it to this device.">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {remote.map(version => <a key={version.appId} href={localizedPath(locale,'/app-studio/'+version.appId)}
            className="group overflow-hidden rounded-xl border bg-card transition-colors hover:border-brand">
            <div className="relative aspect-video overflow-hidden bg-black"><AppThumb definition={version.definition} name={version.definition.title}/></div>
            <div className="grid gap-1 p-3.5"><h3 className="truncate text-[15px] font-medium">{version.definition.title}</h3>
              <p className="inline-flex items-center gap-1 text-xs text-muted-foreground"><Cloud className="size-3" aria-hidden="true"/>{version.status ?? 'private'}</p></div>
          </a>)}
        </div>
      </Section>}
    </div>
    {deleting && <Dialog title="Delete app from this browser?" onClose={() => setDeleting(null)}>
      <p>“{deleting.name}” and its Flowcy chats will be removed from this browser.{deleting.remoteAppId ? ' Uploaded versions and links stay in your account.' : ''}</p>
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={() => setDeleting(null)}>Cancel</Button>
        <Button variant="destructive" onClick={() => {
          const target = deleting;
          setDeleting(null);
          try {deleteApp(target.id);setNotice('App deleted.');refresh();} catch (error) {setNotice(error.message);}
        }}>Delete app</Button>
      </div>
    </Dialog>}
    {notice && <div className="ms-notice" role="status">{notice}<button onClick={() => setNotice('')}>Dismiss</button></div>}
  </div>;
}
