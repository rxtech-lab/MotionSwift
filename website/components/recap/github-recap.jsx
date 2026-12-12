'use client';
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {ChevronLeft,Download,Film,Flame,Globe,HardDrive,Image as ImageIcon,LoaderCircle,LogOut,Music,RotateCcw,SlidersHorizontal,Sparkles} from 'lucide-react';
import {loadProject} from '@motionswift/wasm';
import {AppPreview} from '@/components/apps/preview';
import {RenderControls} from '@/components/apps/controls';
import {GitHubIcon} from '@/components/landing/github-icon';
import ExportDialog from '@/components/editor/export-dialog';
import {Dialog} from '@/components/editor/shell';
import {formatMessage} from '@/lib/i18n/messages.mjs';
import {
  defaultOpeningTitles,
  formatRecapNumber,
  formatRecapShortDate,
  normalizeRecapLocale,
  recapMessages,
  resolveVideoLocale,
} from '@/lib/i18n/recap.mjs';
import {localeNames,locales,localizedPath} from '@/lib/i18n/routing.mjs';
import {recapDefaultsForLocale,recapFieldsForLocale,recapMusic,recapPalettes,recapProject,recapStats,sampleActivity} from '@/lib/apps/recap-template.mjs';
import {recapCalendarColors,recapContributionLevel} from '@/lib/apps/recap-graphics.mjs';
import {clearLocalRecap,loadLocalRecap,saveLocalRecap} from '@/lib/apps/recap-storage.mjs';
import {MotionCanvas} from './motion-canvas';
import {RecapFloatingChat} from './recap-chat';

export default function GitHubRecap({locale:rawLocale}) {
  const locale = normalizeRecapLocale(rawLocale);
  const t = useMemo(() => recapMessages(locale),[locale]);
  const localizedFields = useMemo(() => recapFieldsForLocale(locale),[locale]);
  const localeDefaults = useMemo(() => recapDefaultsForLocale(locale),[locale]);
  const loginErrors = useMemo(() => ({
    unavailable:t.loginUnavailable,
    cancelled:t.loginCancelled,
    expired:t.loginExpired,
    failed:t.loginFailed,
  }),[t]);

  const [currentYear,setCurrentYear] = useState(null);
  const [year,setYear] = useState(null);
  const [attempt,setAttempt] = useState(0);
  const [response,setResponse] = useState(null);
  const [notice,setNotice] = useState('');
  const [answers,setAnswers] = useState(() => recapDefaultsForLocale(locale));
  const [customProject,setCustomProject] = useState(null);
  const [blobs,setBlobs] = useState(() => new Map());
  const [customSoundtrack,setCustomSoundtrack] = useState(null);
  const [soundtrackBlob,setSoundtrackBlob] = useState(null);
  const [chatTurns,setChatTurns] = useState([]);
  const [customized,setCustomized] = useState(false);
  const [draft,setDraft] = useState(null);
  const [exporting,setExporting] = useState(false);
  const [signingOut,setSigningOut] = useState(false);
  const [activeFrame,setActiveFrame] = useState(0);
  const [agentStatus,setAgentStatus] = useState('');
  const seekRef = useRef(null);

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
  },[loginErrors]);

  useEffect(() => {
    if (!year) return;
    const job = new AbortController();
    fetch('/api/github-recap/activity?year='+year,{cache:'no-store',signal:job.signal}).then(async result => {
      if (result.status === 401) return {sample:true};
      const data = await result.json();
      if (!result.ok) throw Error(data.error);
      return {activity:data};
    }).then(data => {if (!job.signal.aborted) setResponse({...data,year,attempt});})
      .catch(error => {if (!job.signal.aborted) setResponse({error:error.message || t.loadActivityError,year,attempt});});
    return () => job.abort();
  },[year,attempt,t.loadActivityError]);

  const result = response?.year === year && response.attempt === attempt ? response : null;
  const activity = useMemo(() => result?.sample ? sampleActivity(year) : result?.activity,[result,year]);

  // Hydrate locally saved recap modifications per (username, year) from localStorage + IndexedDB.
  useEffect(() => {
    if (!activity) return;
    let active = true;
    loadLocalRecap(activity.username,activity.year).then(saved => {
      if (!active) return;
      if (saved?.record) {
        const merged = {...localeDefaults,...(saved.record.answers || {})};
        const targetVideoLocale = resolveVideoLocale(locale,merged.language);
        if (!merged.title || defaultOpeningTitles.has(merged.title.trim())) {
          merged.title = recapMessages(targetVideoLocale).defaultOpeningTitle;
        }
        setAnswers(merged);
        setCustomProject(saved.record.project || null);
        setBlobs(saved.blobs ?? new Map());
        setCustomSoundtrack(saved.record.soundtrack || null);
        setSoundtrackBlob(saved.soundtrackBlob || null);
        setChatTurns(Array.isArray(saved.record.chat) ? saved.record.chat : []);
        setCustomized(Boolean(saved.record.customized));
      } else {
        setAnswers(localeDefaults);
        setCustomProject(null);
        setBlobs(new Map());
        setCustomSoundtrack(null);
        setSoundtrackBlob(null);
        setChatTurns([]);
        setCustomized(false);
      }
    }).catch(() => {});
    return () => {active = false;};
  },[activity?.username,activity?.year,locale,localeDefaults]);

  const videoLocale = resolveVideoLocale(locale,answers.language);
  const baseProject = useMemo(() => activity && recapProject(activity,answers,locale),[activity,answers,locale]);
  const project = customProject ?? baseProject;
  const stats = useMemo(() => activity && recapStats(activity,locale),[activity,locale]);

  const effectiveSoundtrack = useMemo(() => {
    if (answers.music === 'off' && !customSoundtrack) return null;
    if (customSoundtrack && soundtrackBlob) {
      if (customSoundtrack.mode === 'replace') {
        return {...customSoundtrack,blob:soundtrackBlob,url:undefined};
      }
      return {...recapMusic,overlayBlob:soundtrackBlob,name:customSoundtrack.name,mode:'mix'};
    }
    return answers.music === 'on' ? recapMusic : null;
  },[answers.music,customSoundtrack,soundtrackBlob]);

  const palette = answers.customPalette ?? recapPalettes[answers.theme] ?? recapPalettes.lime;
  const [accent] = palette;
  const sample = !!result?.sample;

  const sceneOffsets = useMemo(() => {
    if (!project) return [];
    let cursor = 0;
    return project.scenes.map(scene => {
      const start = cursor;
      cursor += scene.duration;
      const hasImage = scene.layers.some(l => l.kind === 'image');
      const hasVideo = scene.layers.some(l => l.kind === 'video');
      return {id:scene.id,name:scene.name,start,end:cursor,transition:scene.transition?.type,hasImage,hasVideo};
    });
  },[project]);

  const activeSceneIndex = useMemo(() => {
    const idx = sceneOffsets.findIndex(item => activeFrame >= item.start && activeFrame < item.end);
    return idx >= 0 ? idx : 0;
  },[sceneOffsets,activeFrame]);

  const resolveAsset = useCallback(id => blobs.get(id),[blobs]);

  const reviewSource = useMemo(() => {
    if (!project) return null;
    return {
      project,
      frames:project.frames,
      render:async (canvas,frame) => {
        const renderer = await loadProject(project,{resolveAsset:id => blobs.get(id)});
        try { await renderer.renderFrame(canvas,frame); }
        finally { renderer.release(); }
      },
    };
  },[project,blobs]);

  const persistLocally = useCallback(async (nextState,nextBlobs,nextSoundtrackBlob) => {
    if (!activity) return;
    try {
      await saveLocalRecap(activity.username,activity.year,nextState,nextBlobs,nextSoundtrackBlob);
    } catch {
      setNotice(t.saveStorageError);
    }
  },[activity,t.saveStorageError]);

  const handleAgentResult = useCallback((prompt,agentResult) => {
    const nextTurns = agentResult.resetRequested ? [] : [
      ...chatTurns,
      {prompt,reply:agentResult.reply,summaries:agentResult.appliedSummaries},
    ];
    if (agentResult.resetRequested) {
      setAnswers(localeDefaults);
      setCustomProject(null);
      setBlobs(new Map());
      setCustomSoundtrack(null);
      setSoundtrackBlob(null);
      setChatTurns([]);
      setCustomized(false);
      if (activity) clearLocalRecap(activity.username,activity.year).catch(() => {});
      setNotice(t.resetNotice);
      return;
    }
    setAnswers(agentResult.answers);
    setCustomProject(agentResult.changed ? agentResult.project : customProject);
    setBlobs(agentResult.blobs);
    setCustomSoundtrack(agentResult.soundtrack);
    setSoundtrackBlob(agentResult.soundtrackBlob);
    setChatTurns(nextTurns);
    const isCustomized = customized || agentResult.changed;
    setCustomized(isCustomized);
    persistLocally({
      answers:agentResult.answers,
      project:agentResult.changed ? agentResult.project : customProject,
      soundtrack:agentResult.soundtrack,
      chat:nextTurns,
      customized:isCustomized,
    },agentResult.blobs,agentResult.soundtrackBlob);
    if (agentResult.changed) setNotice(t.updatedNotice);
  },[activity,chatTurns,customProject,customized,localeDefaults,persistLocally,t.resetNotice,t.updatedNotice]);

  function handleReset() {
    if (!activity) return;
    if (!window.confirm(t.resetConfirm)) return;
    setAnswers(localeDefaults);
    setCustomProject(null);
    setBlobs(new Map());
    setCustomSoundtrack(null);
    setSoundtrackBlob(null);
    setChatTurns([]);
    setCustomized(false);
    clearLocalRecap(activity.username,activity.year).catch(() => {});
    setNotice(t.restoredNotice);
  }

  function handleClearChat() {
    setChatTurns([]);
    if (activity && customized) {
      persistLocally({answers,project:customProject,soundtrack:customSoundtrack,chat:[],customized},blobs,soundtrackBlob);
    }
  }

  async function signOut() {
    setSigningOut(true);
    try {
      const res = await fetch('/api/github-recap/sign-out',{method:'POST'});
      if (!res.ok) throw Error();
      setAttempt(value => value+1);
    } catch {setNotice(t.signOutError);}
    finally {setSigningOut(false);}
  }

  const playerKey = project ? [
    year,activity?.username,videoLocale,answers.format,answers.music,answers.length,
    customSoundtrack?.blobKey || customSoundtrack?.name || 'default',
    project.width,project.height,
  ].join('/') : 'loading';

  return <div className="ms-studio ms-recap" style={{'--recap-accent':accent}}>
    <div className="ms-recap-backdrop" aria-hidden="true"/>
    <header className="ms-recap-bar">
      <div className="ms-recap-bar-left">
        <a className="ms-recap-back" href={localizedPath(locale,'/examples')} aria-label={t.backToExamples} title={t.backToExamples}>
          <ChevronLeft size={20} aria-hidden="true"/></a>
        <span className="ms-recap-bar-title"><GitHubIcon width={16} aria-hidden="true"/>GitHub Recap</span>
        {year && <span className="ms-recap-bar-year">{year}</span>}
      </div>
      <div className="ms-recap-bar-right">
        {customized && <span className="ms-recap-saved-pill" title={t.savedLocallyTitle}>
          <HardDrive size={12} aria-hidden="true"/>{t.savedLocally}
        </span>}
        <label className="ms-recap-locale" title={t.language}>
          <Globe size={14} aria-hidden="true"/>
          <select aria-label={t.language} value={locale} onChange={event => {
            const next = event.target.value;
            if (next !== locale) location.assign(localizedPath(next,'/examples/github-recap') + location.search + location.hash);
          }}>
            {locales.map(code => <option key={code} value={code}>{localeNames[code]}</option>)}
          </select>
        </label>
        {activity && (sample
          ? <a className="ms-recap-github" href={'/api/github-recap/sign-in?locale='+locale}>
              <GitHubIcon width={15} aria-hidden="true"/>{t.signIn}</a>
          : <div className="ms-recap-user-pill">
              <img src={'https://github.com/'+encodeURIComponent(activity.username)+'.png?size=64'} alt="" width={24} height={24}/>
              <span>@{activity.username}</span>
              <button type="button" className="ms-recap-icon" disabled={signingOut} onClick={signOut} aria-label={t.signOut} title={t.signOut}>
                <LogOut size={14} aria-hidden="true"/></button>
            </div>)}
      </div>
    </header>

    <main className="ms-recap-main">
      <section className="ms-recap-hero">
        <div className="ms-recap-hero-meta">
          <span className="ms-recap-eyebrow"><i aria-hidden="true"/>{t.yearInReview}{year ? ' · '+year : ''}</span>
          {stats?.persona && <span className="ms-recap-persona-pill">
            <Sparkles size={12} aria-hidden="true"/>{stats.persona.title}
          </span>}
        </div>
        <h1>{t.heroTitleLead}<em>{t.heroTitleAccent}</em></h1>
        <p className="ms-recap-subtitle">{t.metaDescription}</p>
      </section>

      <section className="ms-recap-stage" aria-label={t.recapPreview}>
        <div className="ms-recap-player">
          <div className="ms-recap-player-head">
            <div className="ms-recap-player-identity">
              <span className="ms-recap-live" aria-hidden="true"/>
              <strong>{project ? (sample ? t.sampleRecap : '@'+activity.username) : t.preparingRecap}</strong>
              {customSoundtrack && <span className="ms-recap-media-badge"><Music size={11} aria-hidden="true"/>{customSoundtrack.mode === 'mix' ? t.voiceoverMix : t.customAudio}</span>}
            </div>
            {project && <div className="ms-recap-chips">
              <span>{activity.year}</span>
              <span>{Math.floor(project.frames/project.fps/60)}:{String(Math.round(project.frames/project.fps)%60).padStart(2,'0')}</span>
              <span>{formatMessage(t.clipsCount,{count:project.scenes.length})}</span>
              <span>{project.width > project.height ? '16:9' : '9:16'}</span>
            </div>}
          </div>

          <div className="ms-recap-viewport" data-portrait={project && project.height > project.width || undefined}>
            {project ? <AppPreview
              key={playerKey}
              project={project}
              soundtrack={effectiveSoundtrack}
              url={effectiveSoundtrack?.url}
              video
              FrameCanvas={MotionCanvas}
              resolveAsset={resolveAsset}
              onFrameChange={setActiveFrame}
              seekRef={seekRef}
            /> : <div className="ms-recap-skeleton" aria-busy="true"><span/></div>}
            {agentStatus && <div className="ms-recap-overlay" role="status">
              <LoaderCircle className="ms-spin" size={16} aria-hidden="true"/>
              <span>{agentStatus}</span>
            </div>}
          </div>

          {!!sceneOffsets.length && <div className="ms-recap-chapters" role="tablist" aria-label={t.videoScenes}>
            {sceneOffsets.map((scene,index) => <button
              key={scene.id}
              type="button"
              role="tab"
              aria-selected={index === activeSceneIndex}
              className="ms-recap-chapter"
              onClick={() => seekRef.current?.(scene.start)}>
              <span className="ms-recap-chapter-num">{String(index+1).padStart(2,'0')}</span>
              <span>{scene.name}</span>
              {scene.hasImage && <ImageIcon size={11} aria-hidden="true"/>}
              {scene.hasVideo && <Film size={11} aria-hidden="true"/>}
            </button>)}
          </div>}

          <div className="ms-recap-actions">
            <div className="ms-recap-actions-left">
              {customized && <button type="button" className="ms-recap-reset" onClick={handleReset}>
                <RotateCcw size={14} aria-hidden="true"/>{t.reset}</button>}
            </div>
            <div className="ms-recap-actions-right">
              <button type="button" disabled={!project} onClick={() => setDraft({...answers,year})}>
                <SlidersHorizontal size={15} aria-hidden="true"/>{t.customize}</button>
              <button type="button" className="ms-primary" disabled={!project} onClick={() => setExporting(true)}>
                <Download size={15} aria-hidden="true"/>{sample ? t.exportSample : t.exportVideo}</button>
            </div>
          </div>
        </div>
      </section>

      {stats && <section className="ms-recap-bento" aria-label={t.contributionHighlights}>
        <dl className="ms-recap-stats">
          <div>
            <dt>{t.contributions}</dt>
            <dd>{formatRecapNumber(activity.total,locale)}</dd>
            <span className="ms-recap-stat-sub">{formatMessage(t.avgPerActiveDay,{avg:stats.avgPerActiveDay})}</span>
          </div>
          <div>
            <dt>{t.activeDays}</dt>
            <dd>{formatRecapNumber(stats.activeDays,locale)}<small>{stats.consistencyPct}%</small></dd>
            <span className="ms-recap-stat-sub">{formatMessage(t.activeWeeksOf,{active:stats.activeWeeks,total:stats.totalWeeks})}</span>
          </div>
          <div>
            <dt>{t.longestStreak}</dt>
            <dd>{formatRecapNumber(stats.longestStreak,locale)}<small>{t.daysUnit}</small></dd>
            <span className="ms-recap-stat-sub">{stats.streakStart
              ? formatRecapShortDate(stats.streakStart,locale)+' – '+formatRecapShortDate(stats.streakEnd,locale)
              : t.noStreakYet}</span>
          </div>
          <div>
            <dt>{t.busiestDay}</dt>
            <dd>{stats.topDay ? formatRecapShortDate(stats.topDay.date,locale) : '—'}</dd>
            <span className="ms-recap-stat-sub">{stats.topDay
              ? formatMessage(t.contributionsCount,{count:formatRecapNumber(stats.topDay.count,locale)})
              : t.noActivity}</span>
          </div>
        </dl>

        <div className="ms-recap-bento-row">
          <article className="ms-recap-card ms-recap-persona-card">
            <header>
              <span className="ms-recap-card-kicker"><Flame size={13} aria-hidden="true"/>{stats.persona.badge}</span>
              <span className="ms-recap-card-meta">{formatMessage(t.peakWeekday,{weekday:stats.bestWeekday})}</span>
            </header>
            <h3>{stats.persona.title}</h3>
            <p>{stats.persona.summary}</p>
            <div className="ms-recap-split">
              <div className="ms-recap-split-bar" aria-hidden="true">
                <i style={{width:stats.weekdayPct+'%'}}/>
              </div>
              <div className="ms-recap-split-labels">
                <span>{t.weekdays} <strong>{stats.weekdayPct}%</strong></span>
                <span>{t.weekends} <strong>{stats.weekendPct}%</strong></span>
              </div>
            </div>
            <p className="ms-recap-momentum">{stats.momentumLabel}</p>
          </article>

          <article className="ms-recap-card ms-recap-lang-card">
            <header>
              <span className="ms-recap-card-kicker">{t.techStackImpact}</span>
              <span className="ms-recap-card-meta">{formatMessage(t.reposStarsMeta,{
                repos:formatRecapNumber(stats.impact.reposTouched,locale),
                stars:formatRecapNumber(stats.impact.totalStars,locale),
              })}</span>
            </header>
            {stats.languages.length > 0 ? <>
              <div className="ms-recap-lang-bar" aria-hidden="true">
                {stats.languages.map(lang => <i key={lang.name} style={{width:(lang.share*100)+'%',backgroundColor:lang.color || accent}}/>)}
              </div>
              <ul className="ms-recap-lang-list">
                {stats.languages.map(lang => <li key={lang.name}>
                  <i style={{backgroundColor:lang.color || accent}} aria-hidden="true"/>
                  <span>{lang.name}</span>
                  <strong>{Math.max(1,Math.round(lang.share*100))}%</strong>
                </li>)}
              </ul>
            </> : <p>{t.signInLanguages}</p>}
          </article>
        </div>

        <Heatmap activity={activity} top={stats.topDay?.count ?? 0} accent={accent} locale={locale} t={t}/>
      </section>}
    </main>

    <RecapFloatingChat
      locale={locale}
      activity={activity}
      answers={answers}
      project={project}
      blobs={blobs}
      soundtrack={customSoundtrack}
      soundtrackBlob={soundtrackBlob}
      turns={chatTurns}
      onResult={handleAgentResult}
      onClearHistory={handleClearChat}
      onBusyStatus={setAgentStatus}
      reviewSource={reviewSource}
    />

    {(!result || signingOut) && <div className="ms-notice" role="status">{signingOut ? t.signingOut : t.loadingRecap}</div>}
    {result?.error && <div role="alert" className="ms-notice">{result.error}<button onClick={() => setAttempt(n => n+1)}>{t.retry}</button></div>}
    {notice && <div className="ms-notice" role="status">{notice}<button onClick={() => setNotice('')}>{t.dismiss}</button></div>}

    {draft && <Dialog title={t.customizeRecap} onClose={() => setDraft(null)}>
      <form className="ms-recap-fields" onSubmit={event => {
        event.preventDefault();
        const {year:nextYear,...values} = draft;
        const cleanValues = {...values};
        if (cleanValues.theme !== answers.theme) delete cleanValues.customPalette;
        setAnswers(cleanValues);
        setCustomProject(null);
        setYear(nextYear);
        setDraft(null);
        if (activity) {
          setCustomized(true);
          const sameYear = nextYear === activity.year;
          saveLocalRecap(activity.username,nextYear,{
            answers:cleanValues,
            project:null,
            soundtrack:sameYear ? customSoundtrack : null,
            chat:sameYear ? chatTurns : [],
            customized:true,
          },sameYear ? blobs : new Map(),sameYear ? soundtrackBlob : null).catch(() => {});
        }
      }}>
        <label>{t.contributionYear}<select value={draft.year} onChange={event => setDraft({...draft,year:Number(event.target.value)})}>
          {Array.from({length:currentYear-2007},(_,i) => <option key={i}>{currentYear-i}</option>)}
        </select></label>
        <label>{t.videoLanguage}<select value={draft.language || 'auto'} onChange={event => {
          const nextLang = event.target.value;
          const targetLocale = resolveVideoLocale(locale,nextLang);
          setDraft(previous => {
            const nextTitle = !previous.title || defaultOpeningTitles.has(previous.title.trim())
              ? recapMessages(targetLocale).defaultOpeningTitle
              : previous.title;
            return {...previous,language:nextLang,title:nextTitle};
          });
        }}>
          <option value="auto">{formatMessage(t.matchSiteLanguage,{name:localeNames[locale]})}</option>
          {locales.map(code => <option key={code} value={code}>{localeNames[code]}</option>)}
        </select></label>
        <RenderControls fields={localizedFields} runtime={{answers:draft,change:(id,value) => setDraft(previous => ({...previous,[id]:value}))}}/>
        <div className="ms-dialog-actions"><button type="button" onClick={() => setDraft(null)}>{t.cancel}</button>
          <button type="submit" className="ms-primary">{t.applyChanges}</button></div>
      </form>
    </Dialog>}

    {exporting && project && <ExportDialog session={{project,soundtrack:effectiveSoundtrack,blobs}}
      close={() => setExporting(false)} downloadAnalyticsEvent="github_recap_download_click"/>}
  </div>;
}

function Heatmap({activity,top,accent,locale,t}) {
  const colors = recapCalendarColors(accent);
  return <figure className="ms-recap-heatmap">
    <figcaption><span>{formatMessage(t.contributionsInYear,{total:formatRecapNumber(activity.total,locale),year:activity.year})}</span><span className="ms-recap-legend" aria-hidden="true">
      {t.less}{colors.map((color,level) => <i key={level} data-level={level} style={{backgroundColor:color}}/>)}{t.more}</span></figcaption>
    <div className="ms-recap-grid" role="img" aria-label={formatMessage(t.contributionsInYear,{
      total:formatRecapNumber(activity.total,locale),
      year:activity.year,
    })}>
      {activity.cells.map(cell => {
        const level = recapContributionLevel(cell,top);
        return <i key={cell.date} data-level={level} style={{gridRow:cell.row+1,gridColumn:cell.column+1,backgroundColor:colors[level]}}
          title={formatMessage(t.countOnDate,{count:formatRecapNumber(cell.count,locale),date:formatRecapShortDate(cell.date,locale)})}/>;
      })}
    </div>
  </figure>;
}
