'use client';
import {useCallback, useEffect, useMemo, useState} from 'react';
import {ArrowUpRight, Clock, Film, FolderOpen, Layers, Plus, Search, Trash2} from 'lucide-react';
import {cleanMedia, deleteProject, listProjects} from '../../lib/editor/storage.mjs';
import {showcaseExamples} from '../../lib/editor/showcase.mjs';
import {ShowcaseCards} from '../landing/examples';
import {Button} from '../ui/button';
import {Dialog} from './shell';

const starters = [
  {id:'Pulse', detail:'Spring geometry', thumbnail:'Pulse-15'},
  {id:'Title', detail:'Editable typography', thumbnail:'Title-15'},
];
const posters = new Map(showcaseExamples.map(item => [item.id, item.poster]));
const sources = ['All', ...new Set(showcaseExamples.map(item => item.author))];
const relative = new Intl.RelativeTimeFormat(undefined, {numeric:'auto'});
const units = [['year',31536e6],['month',2592e6],['week',6048e5],['day',864e5],['hour',36e5],['minute',6e4]];

function edited(time) {
  if (!time) return null;
  const delta = time - Date.now();
  const [unit, size] = units.find(([, ms]) => Math.abs(delta) >= ms) ?? ['minute', 6e4];
  return 'Edited ' + relative.format(Math.round(delta / size), unit);
}

function Section({id, title, count, description, actions, children}) {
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

function ProjectThumb({project}) {
  const poster = posters.get(project.composition);
  if (poster) return <img className="absolute inset-0 size-full object-contain" src={poster} alt="" loading="lazy"/>;
  return <div className="absolute inset-0 grid place-items-center p-4" style={{background:project.background || '#121a2e'}}>
    <span className="line-clamp-2 text-center font-pixel text-lg text-white/90 [text-shadow:0_2px_12px_#0008]">{project.name}</span>
  </div>;
}

function ProjectCard({project, onDelete}) {
  const seconds = project.fps ? Math.round(project.frames / project.fps) : null;
  return <article className="group relative overflow-hidden rounded-xl border bg-card transition-colors hover:border-brand focus-within:border-brand">
    <a href={'/editor/' + project.id} className="block" aria-label={'Open ' + project.name}>
      <div className="relative aspect-video overflow-hidden bg-black"><ProjectThumb project={project}/></div>
      <div className="grid gap-1.5 p-3.5 pr-12">
        <h3 className="truncate text-[15px] font-medium tracking-tight">{project.name}</h3>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1"><Layers className="size-3" aria-hidden="true"/>{project.sceneCount} {project.sceneCount === 1 ? 'scene' : 'scenes'}</span>
          {seconds != null && <span className="inline-flex items-center gap-1"><Film className="size-3" aria-hidden="true"/>{seconds}s · {project.width}×{project.height}</span>}
        </p>
        {project.updatedAt > 0 && <p className="inline-flex items-center gap-1 text-xs text-muted-foreground"><Clock className="size-3" aria-hidden="true"/>{edited(project.updatedAt)}</p>}
      </div>
    </a>
    <Button variant="ghost" size="icon-sm" className="absolute right-2 bottom-2.5 text-muted-foreground hover:text-destructive"
      onClick={() => onDelete(project)} aria-label={'Delete ' + project.name} title="Delete project">
      <Trash2/>
    </Button>
  </article>;
}

export default function Gallery() {
  const [projects, setProjects] = useState(null);
  const [query, setQuery] = useState('');
  const [source, setSource] = useState('All');
  const [deleting, setDeleting] = useState(null);
  const [notice, setNotice] = useState('');
  const refresh = useCallback(() => {listProjects().then(setProjects).catch(e => {setProjects([]); setNotice(e.message);});}, []);
  useEffect(() => {
    refresh();
    cleanMedia().catch(e => setNotice(e.message));
    window.addEventListener('focus', refresh);
    window.addEventListener('storage', refresh);
    return () => {window.removeEventListener('focus', refresh); window.removeEventListener('storage', refresh);};
  }, [refresh]);
  const open = name => location.assign('/editor/' + crypto.randomUUID() + '?example=' + name);
  const visible = useMemo(() => {
    const term = query.trim().toLowerCase();
    return (projects ?? []).filter(p => !term || p.name.toLowerCase().includes(term));
  }, [projects, query]);
  const examples = source === 'All' ? showcaseExamples : showcaseExamples.filter(item => item.author === source);

  return <div className="ms-gallery">
    <div className="ms-library grid gap-14">
      <header className="flex flex-wrap items-end justify-between gap-5">
        <div className="grid gap-3"><p className="ms-kicker">MotionSwift Studio</p><h1>Your studio</h1>
          <p>Pick up where you left off, start something new, or remix an open-source example.</p></div>
        <nav aria-label="Gallery sections" className="flex gap-1 rounded-lg border bg-card p-1 text-sm">
          {[['new','New'],['projects','Projects'],['examples','Examples']].map(([id, label]) =>
            <a key={id} href={'#' + id + '-heading'} className="rounded-md px-3 py-1.5 text-muted-foreground hover:bg-accent hover:text-foreground">{label}</a>)}
        </nav>
      </header>

      <Section id="new-heading" title="Start a new project">
        <div className="grid gap-4 sm:grid-cols-3">
          <button className="ms-new-tile ms-blank group" onClick={() => open('Blank')} aria-label="Blank project">
            <span className="ms-new-thumb grid place-items-center"><span className="grid size-10 place-items-center rounded-full bg-primary text-primary-foreground transition-transform group-hover:scale-110"><Plus className="size-5" aria-hidden="true"/></span></span>
            <span className="grid gap-0.5 text-left"><strong className="text-[15px] font-medium">Blank project</strong><span className="text-xs text-muted-foreground">Empty canvas</span></span>
          </button>
          {starters.map(e => <button key={e.id} className="ms-new-tile group" onClick={() => open(e.id)} aria-label={'Open example ' + e.id}>
            <img className="ms-new-thumb" src={'/examples/' + e.thumbnail + '.png'} alt="" width="640" height="360"/>
            <span className="flex flex-1 items-center justify-between gap-2 text-left">
              <span className="grid gap-0.5"><strong className="text-[15px] font-medium">{e.id}</strong><span className="text-xs text-muted-foreground">{e.detail}</span></span>
              <ArrowUpRight className="size-4 text-muted-foreground group-hover:text-brand" aria-hidden="true"/>
            </span>
          </button>)}
        </div>
      </Section>

      <Section id="projects-heading" title="Recent projects" count={projects?.length}
        description="Saved in this browser. Clearing site data removes your local projects and media."
        actions={projects?.length > 3 && <label className="relative block w-full sm:w-64">
          <span className="sr-only">Search projects</span>
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true"/>
          <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search projects" style={{paddingLeft:32}}/>
        </label>}>
        {projects === null ? <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-busy="true">
            {[0, 1, 2, 3].map(i => <div key={i} className="aspect-[4/3] animate-pulse rounded-xl border bg-card"/>)}</div>
          : projects.length === 0 ? <div className="grid justify-items-center gap-3 rounded-xl border border-dashed bg-card/50 px-6 py-12 text-center">
            <FolderOpen className="size-8 text-muted-foreground" aria-hidden="true"/>
            <h3>No projects yet</h3>
            <p className="ms-empty-copy max-w-sm text-sm">Your saved projects will appear here. Start with a blank canvas or open one of the examples below.</p>
          </div>
          : visible.length === 0 ? <p className="rounded-xl border border-dashed px-6 py-10 text-center text-sm">No projects match “{query}”.</p>
          : <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {visible.map(p => <ProjectCard key={p.id} project={p} onDelete={setDeleting}/>)}</div>}
      </Section>

      <Section id="examples-heading" title="Examples" count={examples.length}
        description="Open-source Remotion compositions rendered natively by MotionSwift. Opening one creates your own editable copy.">
        <div role="group" aria-label="Filter examples by source" className="-mb-2 flex flex-wrap gap-2">
          {sources.map(name => <Button key={name} size="sm" variant={source === name ? 'default' : 'outline'}
            aria-pressed={source === name} onClick={() => setSource(name)} className="font-mono text-xs">{name}</Button>)}
        </div>
        <ShowcaseCards items={examples}/>
        <a href="/examples/showcase-licenses.txt" className="text-xs text-muted-foreground underline">Source credits and licenses</a>
      </Section>
    </div>
    {deleting && <Dialog title="Delete local project" onClose={() => setDeleting(null)}><p>Delete “{deleting.name}” and its unused media from this device? This can’t be undone.</p>
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={() => setDeleting(null)}>Cancel</Button>
        <Button variant="destructive" onClick={async () => {
          const target = deleting; setDeleting(null);
          try {await deleteProject(target.id, target.commit); setNotice('Project deleted'); refresh();}
          catch (e) {setNotice(e.message);}
        }}>Delete project</Button>
      </div></Dialog>}
    {notice && <div className="ms-notice" role="status">{notice}<button onClick={() => setNotice('')}>Dismiss</button></div>}
  </div>;
}
