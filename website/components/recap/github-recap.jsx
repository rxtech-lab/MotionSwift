'use client';
import {useEffect,useMemo,useState} from 'react';
import {ChevronLeft,Download,LogOut,SlidersHorizontal} from 'lucide-react';
import {AppPreview} from '@/components/apps/preview';
import {RenderControls} from '@/components/apps/controls';
import {GitHubIcon} from '@/components/landing/github-icon';
import ExportDialog from '@/components/editor/export-dialog';
import {Dialog} from '@/components/editor/shell';
import {localizedPath} from '@/lib/i18n/routing.mjs';
import {recapDefaults,recapFields,recapMusic,recapPalettes,recapProject,recapStats,sampleActivity} from '@/lib/apps/recap-template.mjs';
import {recapCalendarColors,recapContributionLevel} from '@/lib/apps/recap-graphics.mjs';
import {MotionCanvas} from './motion-canvas';

const loginErrors = {
  unavailable:'GitHub sign-in is unavailable on this site. You can still try the sample.',
  cancelled:'GitHub sign-in was cancelled.',
  expired:'Your sign-in request expired. Sign in again to continue.',
  failed:'GitHub sign-in did not finish. Please try again.',
};
const shortDate = new Intl.DateTimeFormat('en',{month:'short',day:'numeric',timeZone:'UTC'});

export default function GitHubRecap({locale}) {
  const [currentYear,setCurrentYear] = useState(null);
  const [year,setYear] = useState(null);
  const [attempt,setAttempt] = useState(0);
  const [response,setResponse] = useState(null);
  const [notice,setNotice] = useState('');
  const [answers,setAnswers] = useState(recapDefaults);
  const [draft,setDraft] = useState(null);
  const [exporting,setExporting] = useState(false);
  const [signingOut,setSigningOut] = useState(false);

  useEffect(() => {
    const now = new Date().getUTCFullYear();
    setCurrentYear(now);
    setYear(now);
    const url = new URL(location.href);
    if (url.searchParams.has('login')) {
      setNotice(loginErrors[url.searchParams.get('login')] || '');
      url.searchParams.delete('login');
      history.replaceState(history.state,'',url);
    }
  },[]);
  useEffect(() => {
    if (!year) return;
    const job = new AbortController();
    fetch('/api/github-recap/activity?year='+year,{cache:'no-store',signal:job.signal}).then(async result => {
      if (result.status === 401) return {sample:true};
      const data = await result.json();
      if (!result.ok) throw Error(data.error);
      return {activity:data};
    }).then(data => {if (!job.signal.aborted) setResponse({...data,year,attempt});})
      .catch(error => {if (!job.signal.aborted) setResponse({error:error.message || 'Could not load GitHub activity.',year,attempt});});
    return () => job.abort();
  },[year,attempt]);

  const result = response?.year === year && response.attempt === attempt ? response : null;
  const activity = useMemo(() => result?.sample ? sampleActivity(year) : result?.activity,[result,year]);
  const project = useMemo(() => activity && recapProject(activity,answers),[activity,answers]);
  const stats = useMemo(() => activity && recapStats(activity),[activity]);
  const music = answers.music === 'on' ? recapMusic : null;
  const [accent] = recapPalettes[answers.theme] || recapPalettes.lime;
  const sample = !!result?.sample;

  async function signOut() {
    setSigningOut(true);
    try {
      const response = await fetch('/api/github-recap/sign-out',{method:'POST'});
      if (!response.ok) throw Error();
      setAttempt(value => value+1);
    } catch {setNotice('Could not sign out. Try again.');}
    finally {setSigningOut(false);}
  }

  return <div className="ms-studio ms-recap" style={{'--recap-accent':accent}}>
    <div className="ms-recap-backdrop" aria-hidden="true"/>
    <header className="ms-recap-bar">
      <a className="ms-recap-back" href={localizedPath(locale,'/examples')} aria-label="Back to examples" title="Back to examples">
        <ChevronLeft size={20} aria-hidden="true"/></a>
      <span className="ms-recap-bar-title"><GitHubIcon width={16} aria-hidden="true"/>GitHub Recap</span>
    </header>

    <main className="ms-recap-main">
      <section className="ms-recap-intro">
        <span className="ms-recap-eyebrow"><i aria-hidden="true"/>Year in review{year ? ' · '+year : ''}</span>
        <h1>Your year in code,<br/><em>cut into a film.</em></h1>
        <p>We turn your GitHub contribution calendar into a 30, 60, or 90-second recap — rendered right in your browser, ready to share.</p>
        {activity && <div className="ms-recap-account">
          <img src={'https://github.com/'+encodeURIComponent(activity.username)+'.png?size=96'} alt="" width={44} height={44}/>
          <div>
            <strong>@{activity.username}</strong>
            <span>{sample ? 'Sample data — sign in for yours' : activity.total.toLocaleString('en-US')+' contributions in '+activity.year}</span>
          </div>
          {sample ? <a className="ms-recap-github" href={'/api/github-recap/sign-in?locale='+locale}>
            <GitHubIcon width={16} aria-hidden="true"/>Sign in</a> :
            <button type="button" className="ms-recap-icon" disabled={signingOut} onClick={signOut} aria-label="Sign out" title="Sign out">
              <LogOut size={16} aria-hidden="true"/></button>}
        </div>}
      </section>

      <section className="ms-recap-player" aria-label="Recap preview">
        <div className="ms-recap-player-head">
          <div><span className="ms-recap-live" aria-hidden="true"/>{project ? (sample ? 'Sample recap' : '@'+activity.username) : 'Preparing your recap'}</div>
          {project && <div className="ms-recap-chips">
            <span>{activity.year}</span>
            <span>{Math.floor(project.frames/project.fps/60)}:{String((project.frames/project.fps)%60).padStart(2,'0')}</span>
            <span>{project.scenes.length} clips</span>
            <span>{project.width > project.height ? '16:9' : '9:16'}</span>
          </div>}
        </div>
        {project ? <AppPreview key={[year,activity.username,answers.format,answers.music,answers.length].join('/')} project={project}
          soundtrack={music} url={music?.url} video FrameCanvas={MotionCanvas}/> :
          <div className="ms-recap-skeleton" aria-busy="true"><span/></div>}
        <div className="ms-recap-actions">
          <button type="button" disabled={!project} onClick={() => setDraft({...answers,year})}><SlidersHorizontal size={15} aria-hidden="true"/>Customize</button>
          <button type="button" className="ms-primary" disabled={!project} onClick={() => setExporting(true)}>
            <Download size={15} aria-hidden="true"/>{sample ? 'Export sample' : 'Export video'}</button>
        </div>
      </section>

      {stats && <section className="ms-recap-insights" aria-label="Contribution highlights">
        <dl className="ms-recap-stats">
          <div><dt>Contributions</dt><dd>{activity.total.toLocaleString('en-US')}</dd></div>
          <div><dt>Active days</dt><dd>{stats.activeDays}</dd></div>
          <div><dt>Longest streak</dt><dd>{stats.longestStreak}<small>days</small></dd></div>
          <div><dt>Busiest day</dt><dd>{stats.topDay ? shortDate.format(new Date(stats.topDay.date)) : '—'}</dd></div>
        </dl>
        <Heatmap activity={activity} top={stats.topDay?.count ?? 0} accent={accent}/>
      </section>}
    </main>

    {(!result || signingOut) && <div className="ms-notice" role="status">{signingOut ? 'Signing out…' : 'Loading recap…'}</div>}
    {result?.error && <div role="alert" className="ms-notice">{result.error}<button onClick={() => setAttempt(n => n+1)}>Retry</button></div>}
    {notice && <div className="ms-notice" role="status">{notice}<button onClick={() => setNotice('')}>Dismiss</button></div>}
    {draft && <Dialog title="Customize recap" onClose={() => setDraft(null)}>
      <form className="ms-recap-fields" onSubmit={event => {
        event.preventDefault();
        const {year,...values} = draft;
        setAnswers(values);setYear(year);setDraft(null);
      }}>
        <label>Contribution year<select value={draft.year} onChange={event => setDraft({...draft,year:Number(event.target.value)})}>
          {Array.from({length:currentYear-2007},(_,i) => <option key={i}>{currentYear-i}</option>)}
        </select></label>
        <RenderControls fields={recapFields} runtime={{answers:draft,change:(id,value) => setDraft(previous => ({...previous,[id]:value}))}}/>
        <div className="ms-dialog-actions"><button type="button" onClick={() => setDraft(null)}>Cancel</button>
          <button type="submit" className="ms-primary">Apply changes</button></div>
      </form>
    </Dialog>}
    {exporting && project && <ExportDialog session={{project,soundtrack:music}} close={() => setExporting(false)}/>}
  </div>;
}

function Heatmap({activity,top,accent}) {
  const colors = recapCalendarColors(accent);
  return <figure className="ms-recap-heatmap">
    <figcaption><span>Contribution calendar</span><span className="ms-recap-legend" aria-hidden="true">
      Less{colors.map((color,level) => <i key={level} data-level={level} style={{backgroundColor:color}}/>)}More</span></figcaption>
    <div className="ms-recap-grid" role="img" aria-label={activity.total.toLocaleString('en-US')+' contributions in '+activity.year}>
      {activity.cells.map(cell => {
        const level = recapContributionLevel(cell,top);
        return <i key={cell.date} data-level={level} style={{gridRow:cell.row+1,gridColumn:cell.column+1,backgroundColor:colors[level]}}
          title={cell.count+' on '+shortDate.format(new Date(cell.date))}/>;
      })}
    </div>
  </figure>;
}
