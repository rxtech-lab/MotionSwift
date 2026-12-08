import {formatMessage} from '../i18n/messages.mjs';
import {formatRecapMonthShort,formatRecapNumber,normalizeRecapLocale,recapMessages} from '../i18n/recap.mjs';
import {calendarCells} from './templates.mjs';

// Native MotionSwift layers keep the same chart geometry in playback and export.
const ink = '#f0f6fc', secondary = '#a7b1bc', outline = '#34404b';
const paper = '#0d1117', panel = '#161d25';
const greens = ['#232c36','#0e4429','#006d32','#26a641','#57d364'];
const enMonthNames = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

export const recapSansFont = 'system-ui, -apple-system, "PingFang SC", "PingFang TC", "Hiragino Sans", "Microsoft YaHei", "Noto Sans CJK SC", "Noto Sans JP", sans-serif';
export const recapMonoFont = 'ui-monospace, "SF Mono", Menlo, Consolas, "PingFang SC", "Hiragino Sans", monospace';

const wideChar = /[\u2E80-\u9FFF\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFFEF]/;
const narrowChar = /[\s·|il1/.,:;-]/;

export function estimateTextWidth(text,fontSize,mono=false) {
  let units = 0;
  for (const ch of String(text ?? '')) {
    if (wideChar.test(ch)) units += 1.04;
    else if (mono) units += 0.62;
    else if (narrowChar.test(ch)) units += 0.36;
    else units += 0.64;
  }
  return units * fontSize;
}

function label(name,text,x,y,fontSize,color=ink,{mono=false,maxWidth,from=0,entrance,magicId,align,opacity}={}) {
  return {kind:'text',name,text:String(text),x,y,fontSize,font:(mono ? '500 ' : 'bold ')+fontSize+'px '+(mono ? recapMonoFont : recapSansFont),
    color,from,maxWidth,...(entrance && {entrance}),...(magicId && {magicId}),...(align && {align}),...(opacity !== undefined && {opacity})};
}
function box(name,x,y,width,height,color,{radius=0,from=0,entrance,magicId,gradient,opacity,stroke,strokeWidth}={}) {
  return {kind:'shape',name,x,y,width,height,color,radius,from,entrance,...(magicId && {magicId}),
    ...(gradient && {gradient}),...(opacity !== undefined && {opacity}),...(stroke && {stroke}),...(strokeWidth && {strokeWidth})};
}
function polygon(name,x,y,points,color,stroke,entrance,from=0,magicId) {
  return {kind:'shape',name,x,y,points,color,stroke,strokeWidth:2,entrance,from,...(magicId && {magicId})};
}
function card(x,y,w,h,magicPrefix) {
  return [
    box('Panel border',x,y,w,h,outline,{radius:16,...(magicPrefix && {magicId:magicPrefix+'-border'})}),
    box('Panel',x+1,y+1,w-2,h-2,panel,{radius:15,...(magicPrefix && {magicId:magicPrefix+'-panel'})}),
  ];
}
function chart(id,name,layers,background=paper,transition) {
  return {id,name,composition:'Blank',background,...(transition && {transition}),layers};
}

export function recapContributionLevel({count,level},peak) {
  return level ?? (count ? Math.min(4,1+Math.floor(4*count/Math.max(1,peak))) : 0);
}

export function blendHex(from,to,weight) {
  const target = to.slice(1).match(/../g).map(channel => parseInt(channel,16));
  return '#'+from.slice(1).match(/../g).map((channel,index) => {
    const value = parseInt(channel,16);
    return Math.round(value+(target[index]-value)*weight).toString(16).padStart(2,'0');
  }).join('');
}

export function recapCalendarColors(accent) {
  return ['#1a2026',...[.28,.50,.76].map(weight => blendHex('#161b22',accent,weight)),accent];
}

export function recapCalendarLayers(activity,{w,m,p,top,colors,showMonths=false,focus,locale='en'}) {
  const tag = normalizeRecapLocale(locale);
  const t = recapMessages(tag);
  const cells = activity.cells.length ? activity.cells : calendarCells(activity.year);
  const peak = Math.max(1,...cells.map(cell => cell.count));
  // Stack the two halves in portrait so individual days remain the same size as landscape days.
  const groups = p ? [cells.filter(cell => cell.date.slice(5,7)<='06'),cells.filter(cell => cell.date.slice(5,7)>'06')]
    .filter(group => group.length) : [cells];
  const columns = Math.max(...groups.map(group => group.at(-1).column-group[0].column+1));
  const pad = p ? 22 : 26, left = m+pad, right = w-m-pad;
  const step = (right-left)/columns, gap = 3, size = step-gap;
  const headingY = top+pad;
  const monthSpace = p || showMonths ? 23 : 0;
  const groupHeight = monthSpace+7*step;
  const groupGap = 24;
  const height = pad+37+groups.length*groupHeight+(groups.length-1)*groupGap+pad-gap;
  let legendX = right-173;
  const legend = [];
  if (focus) {
    const items = focus.legend.map(entry => {
      const [key,caption,color] = entry.length === 3 ? entry : [entry[0],entry[0],entry[1]];
      const itemW = 20+Math.ceil(estimateTextWidth(caption,15))+16;
      return {key,caption,color,itemW};
    });
    legendX = right-items.reduce((sum,item) => sum+item.itemW,0)+16;
    let x = legendX;
    for (const {key,caption,color,itemW} of items) {
      legend.push(box('Legend swatch '+key,x,headingY+5,14,14,color,{radius:3}),
        label('Legend '+key,caption,x+20,headingY+3,15,secondary));
      x += itemW;
    }
  } else {
    const highW = Math.ceil(estimateTextWidth(t.more,16));
    const lowW = Math.ceil(estimateTextWidth(t.less,16));
    const highX = right-highW;
    const swatchesW = colors.length*17-3;
    const swatchStartX = highX-8-swatchesW;
    legendX = swatchStartX-8-lowW;
    legend.push(label('Legend low',t.less,legendX,headingY+3,16,secondary),
      ...colors.map((color,i) => box('Intensity '+i,swatchStartX+i*17,headingY+5,14,14,color,{radius:3,magicId:'cal-intensity-'+i})),
      label('Legend high',t.more,highX,headingY+3,16,secondary));
  }
  const layers = [
    box('Calendar border',m,top,w-2*m,height,'#283038',{radius:22,magicId:'cal-border'}),
    box('Calendar panel',m+1,top+1,w-2*m-2,height-2,paper,{radius:21,magicId:'cal-panel'}),
    label('Calendar caption',t.contributionCalendar,left,headingY,p ? 21 : 24,secondary,{maxWidth:Math.max(80,legendX-left-15),magicId:'cal-caption'}),
    ...legend,
  ];
  groups.forEach((group,index) => {
    const firstColumn = group[0].column;
    const y = headingY+37+monthSpace+index*(groupHeight+groupGap);
    for (const cell of group) {
      const x = left+(cell.column-firstColumn)*step;
      if (monthSpace && cell.date.endsWith('-01')) {
        const monthIdx = Number(cell.date.slice(5,7))-1;
        const enMonth = enMonthNames[monthIdx];
        const localizedMonth = formatRecapMonthShort(monthIdx,tag);
        layers.push(label('Month '+enMonth,localizedMonth,x,y-monthSpace,14,secondary,{mono:true,magicId:'cal-month-'+enMonth}));
      }
      const color = focus ? focus.color(cell) : colors[recapContributionLevel(cell,peak)];
      layers.push(box(cell.date,x,y+cell.row*step,size,size,color,{radius:Math.min(3,size/4),magicId:'day-'+cell.date}));
    }
  });
  return layers;
}

export function recapCalendarHighlights(layers,duration,fps,accent,includes=()=>true,offset=0) {
  const days = layers.filter(layer => /^\d{4}-\d{2}-\d{2}$/.test(layer.name) && includes(layer.name));
  if (!days.length) return [];
  const start = Math.min(Math.max(0,duration-10),Math.max(Math.round(fps*.17),Math.max(0,offset)));
  const hold = Math.min(Math.round(fps*.65),Math.max(4,Math.floor((duration-start)*.25)));
  const pulseFrames = 5;
  const span = Math.max(1,duration-start-hold-pulseFrames);
  // Stagger every date independently. The highlights overlap so each day gets a visible pulse.
  const step = span/Math.max(1,days.length-1);
  const glow = blendHex(accent,'#ffffff',.65);
  return days.flatMap((day,i) => {
    const from = start+i*step;
    if (from+pulseFrames > duration) return [];
    return [
      {...day,magicId:undefined,name:'Highlight '+day.name,x:day.x-1,y:day.y-1,width:day.width+2,height:day.height+2,
        radius:day.radius+1,color:glow,from,duration:1.5},
      {...day,magicId:undefined,name:'Fade '+day.name,color:blendHex(day.color,glow,.55),from:from+1.5,duration:1.5},
      {...day,magicId:undefined,name:'Tail '+day.name,color:blendHex(day.color,glow,.23),from:from+3,duration:pulseFrames-3},
    ];
  });
}

function calendar(activity,layout,colors,stats,transition,locale,t) {
  const {w,h,m,p} = layout;
  const inner = w-2*m, metaY = h*(p ? .13 : .10);
  const weeksPill = stats.activeWeeks ? formatMessage(t.activeWeeksPill,{active:stats.activeWeeks,total:stats.totalWeeks}) : '';
  const layers = [
    box('Ambient glow',-w*.1,-h*.2,w*1.2,h*.7,colors[4],{gradient:{type:'radial',colors:[blendHex('#080b0f',colors[4],.22),'#080b0f']},opacity:.65}),
    label('Account','@'+activity.username,m,metaY,21,secondary,{mono:true,maxWidth:inner-100,magicId:'meta-handle'}),
    label('Year',activity.year,w-m-58,metaY,23,colors[4],{mono:true,magicId:'meta-year'}),
    label('Total',formatMessage(t.contributionsInline,{count:formatRecapNumber(activity.total,locale)}),m,h*(p ? .19 : .20),p ? 46 : 54,ink,{maxWidth:inner,magicId:'hero-stat'}),
  ];
  if (weeksPill) {
    const pillW = Math.min(inner,Math.max(180,Math.ceil(estimateTextWidth(weeksPill,14,true))+28));
    layers.push(
      box('Weeks pill',m,h*(p ? .27 : .315),pillW,30,blendHex('#080b0f',colors[4],.16),{radius:15,stroke:blendHex('#080b0f',colors[4],.45),strokeWidth:1,from:6,entrance:'fade'}),
      label('Weeks text',weeksPill,m+14,h*(p ? .27 : .315)+7,14,colors[4],{mono:true,maxWidth:pillW-28,from:6,entrance:'fade'}),
    );
  }
  layers.push(...recapCalendarLayers(activity,{...layout,top:h*(p ? .35 : .42),colors,showMonths:true,locale}));
  return chart('heatmap',t.sceneCalendar,layers,'#080b0f',transition);
}

function activityChart(activity,{w,h,m,p},accent,transition,locale,t) {
  const categories = [
    ['reviews',t.catReviews,t.axisReviews,'#56d364'],
    ['issues',t.catIssues,t.axisIssues,'#79c0ff'],
    ['pullRequests',t.catPullRequests,t.axisPRs,'#d2a8ff'],
    ['commits',t.catCommits,t.axisCommits,'#ffb86c'],
  ];
  const amounts = categories.map(([key]) => activity.mix?.[key] ?? 0);
  const total = amounts.reduce((sum,n) => sum+n,0);
  const pct = amounts.map(n => total ? n/total : 0);
  // Use the same radial scale on all four axes. The largest category reaches the outer guide.
  const peak = Math.max(1,...amounts);
  const radial = amounts.map(n => n/peak);
  const cx = p ? w/2 : w*.29, cy = p ? 326 : 303, r = p ? 142 : 134;
  const directions = [[0,-1],[1,0],[0,1],[-1,0]];
  const diamond = factors => directions.map(([dx,dy],i) => [dx*r*factors[i],dy*r*factors[i]]);
  const panels = p ? [m,154,w-2*m,353] : [m,139,w-2*m,345];
  const layers = [
    box('Accent rule',m,h*.04,44,4,accent,{radius:2,magicId:'section-rule'}),
    label('Year','GITHUB  /  '+activity.year,m,h*.062,17,secondary,{mono:true,magicId:'section-eyebrow'}),
    label('Title',t.activityOverviewTitle,m,h*.118,p ? 39 : 47,ink,{maxWidth:w-2*m,magicId:'section-title'}),
    ...card(...panels,'overview'),
  ];
  for (const scale of [1,.75,.5,.25]) {
    layers.push(polygon('Guide '+scale,cx,cy,diamond(Array(4).fill(scale)),panel,outline));
  }
  layers.push(box('Horizontal axis',cx-r,cy,2*r,1,outline),box('Vertical axis',cx,cy-r,1,2*r,outline));
  if (total) layers.push(polygon('Activity mix',cx,cy,diamond(radial),blendHex(panel,accent,.28),accent,'expand',4));
  categories.forEach(([key,name,short,color],i) => {
    const [dx,dy] = directions[i], edgeX = cx+dx*(r+6), edgeY = cy+dy*(r+6);
    const labelWidth = Math.ceil(estimateTextWidth(short,13,true));
    const axisX = dx < 0 ? Math.max(m+8,edgeX-labelWidth) : dx > 0 ? edgeX : edgeX-labelWidth/2;
    const axisMaxW = dx < 0 ? Math.max(24,edgeX-m-8) : dx > 0 ? Math.max(24,w-m-edgeX-8) : undefined;
    layers.push(label('Axis '+key,short,axisX,
      dy < 0 ? edgeY-16 : dy > 0 ? edgeY : edgeY-8,13,secondary,{mono:true,maxWidth:axisMaxW}));
    if (pct[i]) layers.push(box('Vertex '+key,cx+dx*r*radial[i]-4,cy+dy*r*radial[i]-4,8,8,ink,{radius:4,from:20}));
    const x = p ? m : w*.56, y = (p ? 553 : 165)+i*(p ? 76 : 72), width = w-m-x-(p ? 0 : 18);
    const share = pct[i] > 0 && pct[i] < .01 ? '<1%' : Math.round(100*pct[i])+'%';
    layers.push(label('Type '+key,name,x,y,20,ink,{maxWidth:width*.52}),
      label('Count '+key,formatRecapNumber(amounts[i],locale)+' · '+share,x+width*.54,y+2,16,secondary,{mono:true,maxWidth:width*.46}),
      box('Track '+key,x,y+35,width,7,outline,{radius:3}));
    if (pct[i]) layers.push(box('Share '+key,x,y+35,width*pct[i],7,color,{radius:3,from:5+i*3,entrance:'grow-right'}));
  });
  return chart('mix',t.sceneActivityOverview,layers,paper,transition);
}

function languagesScene(activity,{w,h,m,p},accent,stats,transition,locale,t) {
  const inner = w-m*2;
  const langs = stats.languages.slice(0,5);
  const layers = [
    box('Accent rule',m,h*.04,44,4,accent,{radius:2,magicId:'section-rule'}),
    label('Eyebrow',formatMessage(t.techStackEyebrow,{year:activity.year}),m,h*.062,17,secondary,{mono:true,maxWidth:inner,magicId:'section-eyebrow'}),
    label('Title',langs.length ? t.languagesTitle : t.codeFootprintTitle,m,h*.118,p ? 38 : 46,ink,{maxWidth:inner,magicId:'section-title'}),
  ];
  const barY = h*(p ? .23 : .27), barH = p ? 24 : 28;
  if (langs.length) {
    layers.push(...card(m,barY-20,inner,p ? 370 : 210,'lang-card'));
    let cursor = m+20;
    const usable = inner-40;
    const gap = 5;
    const totalGaps = Math.max(0,langs.length-1)*gap;
    langs.forEach((lang,i) => {
      const segW = Math.max(10,(usable-totalGaps)*lang.share);
      layers.push(box('Lang segment '+i,cursor,barY,segW,barH,lang.color || accent,{radius:6,from:4+i*3,entrance:'grow-right'}));
      cursor += segW+gap;
    });
    const listTop = barY+barH+(p ? 34 : 30);
    langs.forEach((lang,i) => {
      const col = p ? 0 : i%2;
      const row = p ? i : Math.floor(i/2);
      const x = m+20+(p ? 0 : col*(usable/2+12));
      const y = listTop+row*(p ? 56 : 44);
      const colW = p ? usable : usable/2-12;
      const pct = Math.max(1,Math.round(lang.share*100))+'%';
      layers.push(
        box('Lang dot '+i,x,y+5,12,12,lang.color || accent,{radius:6,from:8+i*3,entrance:'scale-pop'}),
        label('Lang name '+i,lang.name,x+22,y,p ? 22 : 20,ink,{maxWidth:colW-95,from:8+i*3,entrance:'slide-right'}),
        label('Lang share '+i,pct,x+colW-64,y+2,p ? 20 : 18,accent,{mono:true,from:10+i*3,entrance:'fade'}),
      );
    });
  } else {
    layers.push(label('No languages',t.noLanguagesVideo,m,h*.4,24,secondary,{maxWidth:inner}));
  }
  // Bottom impact KPI strip
  const metrics = [
    [t.kpiReposTouched,formatRecapNumber(stats.impact.reposTouched || activity.repositories?.length || 0,locale)],
    [t.kpiStarsAcrossRepos,stats.impact.totalStars ? '★ '+formatRecapNumber(stats.impact.totalStars,locale) : '—'],
    [t.kpiConsistency,stats.consistencyPct+'%'],
  ];
  const stripY = h*(p ? .66 : .73), cardH = p ? 82 : 96;
  const kpiW = p ? inner : (inner-24)/3;
  metrics.forEach(([caption,value],i) => {
    const x = p ? m : m+i*(kpiW+12);
    const y = p ? stripY+i*(cardH+12) : stripY;
    layers.push(
      ...card(x,y,kpiW,cardH),
      label('Impact label '+i,caption,x+18,y+16,12,secondary,{mono:true,maxWidth:kpiW-36,from:12+i*3,entrance:'fade'}),
      label('Impact value '+i,value,x+18,y+(p ? 38 : 44),p ? 28 : 30,i === 2 ? accent : ink,{maxWidth:kpiW-36,from:14+i*3,entrance:'rise'}),
    );
  });
  return chart('languages',t.sceneLanguages,layers,paper,transition);
}

function repositoryCards(activity,{w,h,m,p},accent,transition,locale,t) {
  const repos = activity.repositories ?? [], inner = w-m*2;
  const layers = [
    box('Accent rule',m,h*.04,44,4,accent,{radius:2,magicId:'section-rule'}),
    label('Year',formatMessage(t.publicReposEyebrow,{year:activity.year}),m,h*.062,17,secondary,{mono:true,maxWidth:inner,magicId:'section-eyebrow'}),
    label('Title',t.reposTitle,m,h*.118,p ? 39 : 46,ink,{maxWidth:inner,magicId:'section-title'}),
  ];
  const cardW = p ? inner : (inner-28)/3, cardH = p ? 207 : 292;
  const maxDays = Math.max(1,...repos.map(repo => repo.commitDays ?? 0));
  repos.forEach((repo,i) => {
    const x = p ? m : m+i*(cardW+14), y = p ? 203+i*(cardH+16) : 158;
    const px = x+18, usable = cardW-36, from = 4+i*4;
    const [owner,...path] = repo.name.split('/');
    const langColor = repo.color || accent;
    layers.push(
      ...card(x,y,cardW,cardH),
      box('Repo stripe '+i,x+1,y+1,cardW-2,4,langColor,{radius:2,from,entrance:'grow-right'}),
      label('Owner '+i,owner+' /',px,y+19,16,secondary,{mono:true,maxWidth:usable,from,entrance:'fade'}),
      label('Repository '+i,path.join('/') || owner,px,y+46,p ? 28 : 23,ink,{maxWidth:usable,from,entrance:'rise'}),
      box('Language color '+i,px,y+93,11,11,repo.color || '#87929d',{radius:6,from}),
      label('Language '+i,repo.language || t.unspecifiedLanguage,px+18,y+87,16,secondary,{maxWidth:usable*.65,from}),
      label('Stars '+i,'★ '+formatRecapNumber(repo.stars,locale),px+usable*.72,y+86,16,'#e9c468',{maxWidth:usable*.28,from}));
    const days = repo.commitDays;
    const detail = [
      [repo.pullRequests,t.unitPRs],
      [repo.issues,t.unitIssues],
      [repo.reviews,t.unitReviews],
    ].filter(([count]) => count>0)
      .map(([count,tpl]) => formatMessage(tpl,{count:formatRecapNumber(count,locale)})).join('  ·  ');
    if (days) layers.push(
      label('Commit days '+i,formatMessage(days===1 ? t.commitDayOne : t.commitDayMany,{count:formatRecapNumber(days,locale)}),px,y+(p ? 118 : 152),20,ink,{maxWidth:usable,from}),
      box('Commit track '+i,px,y+(p ? 149 : 190),usable,8,outline,{radius:4}),
      box('Commit bar '+i,px,y+(p ? 149 : 190),usable*days/maxDays,8,greens[4],{radius:4,from,entrance:'grow-right'}));
    if (detail) layers.push(label('Contributions '+i,detail,px,y+cardH-38,15,secondary,{maxWidth:usable,from}));
  });
  if (!repos.length) layers.push(label('Empty',t.noPublicRepos,m,h*.45,26,secondary,{maxWidth:inner}));
  return chart('repositories',t.sceneRepositories,layers,paper,transition);
}

function personaScene(activity,{w,h,m,p},[accent,dark,muted],stats,transition,locale,t) {
  const inner = w-m*2;
  const white = '#f8f8ed';
  const {persona,weekdayPct,weekendPct,momentumLabel} = stats;
  const splitY = h*(p ? .56 : .62);
  const splitW = inner-40;
  const wdW = Math.max(8,splitW*(weekdayPct/100));
  const weW = Math.max(8,splitW-wdW-6);
  const badgeText = persona.badge.toUpperCase();
  const badgeW = Math.min(inner,Math.max(150,Math.ceil(estimateTextWidth(badgeText,14,true))+32));
  const layers = [
    box('Persona glow',w*.15,-h*.15,w*.9,h*.8,accent,{gradient:{type:'radial',colors:[blendHex(dark,accent,.26),dark]},opacity:.85}),
    box('Badge pill',m,h*(p ? .10 : .11),badgeW,32,blendHex(dark,accent,.18),{radius:16,stroke:accent,strokeWidth:1,from:2,entrance:'scale-pop'}),
    label('Badge text',badgeText,m+16,h*(p ? .10 : .11)+8,14,accent,{mono:true,maxWidth:badgeW-32,from:2,entrance:'fade'}),
    label('Persona title',persona.title,m,h*(p ? .19 : .22),p ? 56 : 72,white,{maxWidth:inner,from:4,entrance:'scale-pop',magicId:'hero-title'}),
    label('Persona summary',persona.summary,m,h*(p ? .33 : .41),p ? 22 : 24,blendHex(white,accent,.35),{maxWidth:inner,from:8,entrance:'rise'}),
    ...card(m,splitY-20,inner,p ? 245 : 155),
    label('Rhythm title',t.rhythmTitle,m+20,splitY,14,secondary,{mono:true,maxWidth:splitW,from:10,entrance:'fade'}),
    box('Weekday bar',m+20,splitY+30,wdW,16,accent,{radius:8,from:12,entrance:'grow-right'}),
    box('Weekend bar',m+20+wdW+6,splitY+30,weW,16,blendHex(muted,white,.35),{radius:8,from:16,entrance:'grow-right'}),
    label('Weekday label',formatMessage(t.weekdaysShare,{pct:weekdayPct}),m+20,splitY+58,18,white,{maxWidth:p ? splitW : splitW*.48,from:14,entrance:'fade'}),
    label('Weekend label',formatMessage(t.weekendsShare,{pct:weekendPct}),m+20+(p ? 0 : splitW*.52),splitY+(p ? 92 : 58),18,secondary,{maxWidth:p ? splitW : splitW*.46,from:16,entrance:'fade'}),
    label('Momentum',momentumLabel,m+20,splitY+(p ? 148 : 98),p ? 19 : 17,accent,{mono:true,maxWidth:splitW,from:18,entrance:'slide-right'}),
  ];
  return chart('persona',t.scenePersona,layers,dark,transition);
}

export function recapGraphics(activity,width,height,colors,palette,stats,transitionFor,locale='en') {
  const tag = normalizeRecapLocale(locale);
  const t = recapMessages(tag);
  const layout = {w:width,h:height,p:height>width,m:Math.round(width*.045)};
  const [accent] = palette;
  const scenes = [calendar(activity,layout,colors,stats,transitionFor('heatmap','magic-move'),tag,t)];
  if (activity.mix && Object.values(activity.mix).some(n => Number.isFinite(n))) {
    scenes.push(activityChart(activity,layout,accent,transitionFor('mix','zoom-through'),tag,t));
  }
  scenes.push(languagesScene(activity,layout,accent,stats,transitionFor('languages','slide-up'),tag,t));
  scenes.push(repositoryCards(activity,layout,accent,transitionFor('repositories','magic-move'),tag,t));
  scenes.push(personaScene(activity,layout,palette,stats,transitionFor('persona','zoom-through'),tag,t));
  return scenes;
}
