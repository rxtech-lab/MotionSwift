import {formatMessage} from '../i18n/messages.mjs';
import {
  formatRecapMonthLong,
  formatRecapNumber,
  formatRecapShortDate,
  formatRecapWeekdayLong,
  formatRecapWeekdayShort,
  normalizeRecapLocale,
  recapMessages,
  resolveVideoLocale,
} from '../i18n/recap.mjs';
import {calendarCells} from './templates.mjs';
import {blendHex,estimateTextWidth,recapCalendarColors,recapCalendarHighlights,recapCalendarLayers,recapGraphics,recapSansFont} from './recap-graphics.mjs';

const fps = 24;
const enWeekdayNames = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];

export const recapMusic = {url:'/github-recap/commit-rhythm.mp3',start:0,trimStart:0,trimEnd:90,fadeIn:.08,fadeOut:.6};

export function recapFieldsForLocale(locale='en') {
  const t = recapMessages(locale);
  return [
    {id:'length',type:'Choice',label:t.fieldLength,initial:'60',options:[
      {label:t.length30,value:'30',description:t.length30Desc},
      {label:t.length60,value:'60',description:t.length60Desc},
      {label:t.length90,value:'90',description:t.length90Desc}]},
    {id:'title',type:'TextField',label:t.fieldTitle,initial:t.defaultOpeningTitle,maxLength:24},
    {id:'theme',type:'Choice',label:t.fieldTheme,initial:'lime',options:[
      {label:t.themeLime,value:'lime'},{label:t.themeOrchid,value:'orchid'},{label:t.themeGlacier,value:'glacier'}]},
    {id:'format',type:'Choice',label:t.fieldFormat,initial:'landscape',options:[
      {label:t.formatLandscape,value:'landscape'},{label:t.formatPortrait,value:'portrait'}]},
    {id:'transitions',type:'Choice',label:t.fieldTransitions,initial:'magic',options:[
      {label:t.transitionMagic,value:'magic'},{label:t.transitionCinematic,value:'cinematic'},{label:t.transitionSnappy,value:'snappy'}]},
    {id:'music',type:'Choice',label:t.fieldMusic,initial:'on',options:[
      {label:t.musicOn,value:'on'},{label:t.musicOff,value:'off'}]},
  ];
}

export const recapFields = recapFieldsForLocale('en');

export const recapPalettes = {
  lime:['#d6ff61','#17221b','#344734'],
  orchid:['#efb6ff','#281f2d','#57415f'],
  glacier:['#93e4ff','#152532','#314d60'],
};

export function recapDefaultsForLocale(locale='en') {
  return {
    ...Object.fromEntries(recapFieldsForLocale(locale).map(field => [field.id,field.initial])),
    language:'auto',
  };
}

export const recapDefaults = recapDefaultsForLocale('en');

export function sampleActivity(year) {
  let seed = Number(year);
  const cells = calendarCells(year).map((cell,i) => {
    seed = (Math.imul(seed,1664525)+1013904223) >>> 0;
    const weekday = cell.row !== 0 && cell.row !== 6;
    const count = Math.max(0,Math.round((seed/2**32)**2*(weekday ? 23 : 12)+Math.sin(i/31)*3-2));
    return {...cell,count};
  });
  const total = cells.reduce((sum,cell) => sum+cell.count,0);
  const issues = Math.floor(total*.09), reviews = Math.floor(total*.17), pullRequests = Math.floor(total*.24);
  const repositories = [
    {name:'octocat/orbit-studio',language:'Swift',color:'#f05138',stars:128,commitDays:83,pullRequests:34},
    {name:'octocat/pixel-lab',language:'TypeScript',color:'#3178c6',stars:76,commitDays:57,pullRequests:19,issues:8},
    {name:'octocat/atlas',language:'Rust',color:'#dea584',stars:42,commitDays:31,reviews:12},
  ];
  return {username:'octocat',year,cells,total,
    mix:{commits:total-issues-reviews-pullRequests,issues,reviews,pullRequests},
    repositories,
    languages:[
      {name:'Swift',color:'#f05138',count:151,share:0.507},
      {name:'TypeScript',color:'#3178c6',count:103,share:0.346},
      {name:'Rust',color:'#dea584',count:43,share:0.147},
    ],
    impact:{reposTouched:8,newRepos:3,privateCount:0,totalStars:246},
    profile:{name:'The Octocat',followers:14200,createdAt:'2011-01-25T18:44:36Z'}};
}

function deriveLanguages(activity) {
  if (Array.isArray(activity.languages) && activity.languages.length) return activity.languages;
  const tally = new Map();
  for (const repo of activity.repositories ?? []) {
    if (!repo.language) continue;
    const weight = (repo.commitDays ?? 0)+(repo.pullRequests ?? 0)*2+(repo.reviews ?? 0)+(repo.issues ?? 0) || 1;
    const item = tally.get(repo.language) ?? {name:repo.language,color:repo.color || '#8b949e',count:0};
    item.count += weight;
    tally.set(repo.language,item);
  }
  const ranked = [...tally.values()].sort((a,b) => b.count-a.count || a.name.localeCompare(b.name));
  const total = ranked.reduce((sum,item) => sum+item.count,0);
  if (!total) return [];
  return ranked.slice(0,5).map(item => ({...item,share:Math.round(item.count/total*1000)/1000}));
}

function computePersona({total,activeDays,consistencyPct,longestStreak,weekendPct,peakMultiplier,mix,impact},locale,t) {
  if (!total) return {title:t.personaFreshTitle,badge:t.personaBadge,summary:t.personaFreshSummary};
  const mixTotal = (mix?.commits ?? 0)+(mix?.pullRequests ?? 0)+(mix?.reviews ?? 0)+(mix?.issues ?? 0);
  const prShare = mixTotal ? ((mix?.pullRequests ?? 0)+(mix?.reviews ?? 0))/mixTotal : 0;
  if (longestStreak >= 35) {
    return {title:t.personaStreakTitle,badge:t.personaBadge,
      summary:formatMessage(t.personaStreakSummary,{days:longestStreak,pct:consistencyPct})};
  }
  if (weekendPct >= 34) {
    return {title:t.personaWeekendTitle,badge:t.personaBadge,
      summary:formatMessage(t.personaWeekendSummary,{pct:weekendPct,days:activeDays})};
  }
  if (prShare >= 0.35 && (mix?.reviews ?? 0) > 10) {
    return {title:t.personaPrTitle,badge:t.personaBadge,
      summary:formatMessage(t.personaPrSummary,{pct:Math.round(prShare*100)})};
  }
  if (consistencyPct >= 62) {
    const repos = Math.max(1,impact.reposTouched || 1);
    return {title:t.personaSteadyTitle,badge:t.personaBadge,
      summary:formatMessage(repos === 1 ? t.personaSteadySummaryOne : t.personaSteadySummaryMany,{pct:consistencyPct,repos})};
  }
  if (peakMultiplier >= 4.5) {
    return {title:t.personaBurstTitle,badge:t.personaBadge,
      summary:formatMessage(t.personaBurstSummary,{multiplier:peakMultiplier})};
  }
  return {title:t.personaCraftTitle,badge:t.personaBadge,
    summary:formatMessage(t.personaCraftSummary,{total:formatRecapNumber(total,locale)})};
}

export function recapStats(activity,locale='en') {
  const tag = normalizeRecapLocale(locale);
  const t = recapMessages(tag);
  const months = Array(12).fill(0);
  const daysByMonth = Array.from({length:12},() => []);
  const weekdayTotals = Array(7).fill(0);
  const weekTotals = new Map();
  let activeDays = 0, streak = 0, longestStreak = 0;
  let topDay, runStart, previousActiveDay, streakStart, streakEnd;
  for (const {date,count,row,column} of activity.cells) {
    const month = Number(date.slice(5,7))-1;
    months[month] += count;
    daysByMonth[month].push(count);
    if (Number.isInteger(row) && row >= 0 && row < 7) weekdayTotals[row] += count;
    if (Number.isInteger(column)) weekTotals.set(column,(weekTotals.get(column) ?? 0)+count);
    if (count) {
      activeDays++;
      const day = Date.parse(date)/86400000;
      if (day !== previousActiveDay+1) {streak = 0;runStart = date;}
      previousActiveDay = day;
      streak++;
      if (streak > longestStreak) {longestStreak=streak;streakStart=runStart;streakEnd=date;}
      if (!topDay || count > topDay.count) topDay = {date,count};
    }
  }
  const totalDays = Math.max(1,activity.cells.length || 365);
  const consistencyPct = Math.round(activeDays/totalDays*100);
  const avgPerActiveDay = activeDays ? Math.round(activity.total/activeDays*10)/10 : 0;
  const peakMultiplier = avgPerActiveDay && topDay ? Math.round(topDay.count/avgPerActiveDay*10)/10 : 0;
  const highest = Math.max(...months);
  const peakMonth = highest ? months.indexOf(highest) : -1;
  const peak = peakMonth >= 0 ? formatRecapMonthLong(activity.year,peakMonth,tag) : t.noActivity;
  const weekendTotal = weekdayTotals[0]+weekdayTotals[6];
  const weekdayTotal = weekdayTotals.slice(1,6).reduce((sum,n) => sum+n,0);
  const splitSum = weekdayTotal+weekendTotal;
  const weekendPct = splitSum ? Math.round(weekendTotal/splitSum*100) : 0;
  const weekdayPct = splitSum ? 100-weekendPct : 100;
  const bestWeekdayCount = Math.max(...weekdayTotals);
  const bestWeekdayIndex = bestWeekdayCount ? weekdayTotals.indexOf(bestWeekdayCount) : -1;
  const bestWeekday = bestWeekdayIndex >= 0 ? formatRecapWeekdayLong(bestWeekdayIndex,tag) : t.noActivity;
  const totalWeeks = weekTotals.size || 52;
  const activeWeeks = [...weekTotals.values()].filter(v => v > 0).length;
  const h1Total = months.slice(0,6).reduce((s,n) => s+n,0);
  const h2Total = months.slice(6,12).reduce((s,n) => s+n,0);
  let momentumLabel = t.momentumBalanced;
  if (h1Total > 0 && h2Total > 0) {
    const delta = Math.round((h2Total-h1Total)/h1Total*100);
    if (delta >= 12) momentumLabel = formatMessage(t.momentumH2,{delta});
    else if (delta <= -12) momentumLabel = formatMessage(t.momentumH1,{pct:Math.round(h1Total/(h1Total+h2Total)*100)});
    else momentumLabel = formatMessage(t.momentumSteady,{h1:formatRecapNumber(h1Total,tag),h2:formatRecapNumber(h2Total,tag)});
  } else if (h2Total > 0) momentumLabel = t.momentumLate;
  else if (h1Total > 0) momentumLabel = t.momentumStrongStart;

  const languages = deriveLanguages(activity);
  const totalStars = activity.impact?.totalStars ?? (activity.repositories ?? []).reduce((s,r) => s+(r.stars ?? 0),0);
  const impact = {
    reposTouched:activity.impact?.reposTouched ?? (activity.repositories?.length ?? 0),
    newRepos:activity.impact?.newRepos ?? 0,
    privateCount:activity.impact?.privateCount ?? 0,
    totalStars,
  };
  const persona = computePersona({total:activity.total,activeDays,consistencyPct,longestStreak,weekendPct,
    peakMultiplier,mix:activity.mix,impact},tag,t);
  return {months,daysByMonth,activeDays,longestStreak,streakStart,streakEnd,topDay,highest,peak,peakMonth,
    totalDays,consistencyPct,avgPerActiveDay,peakMultiplier,weekdayTotals,bestWeekday,weekdayTotal,weekendTotal,
    weekdayPct,weekendPct,activeWeeks,totalWeeks,h1Total,h2Total,momentumLabel,languages,impact,persona};
}

export function recapProject(activity,answers,locale='en') {
  const tag = resolveVideoLocale(locale,answers?.language);
  const t = recapMessages(tag);
  const portrait = answers.format === 'portrait';
  const width = portrait ? 540 : 960, height = portrait ? 960 : 540;
  const margin = Math.round(width*.065), inner = width-margin*2;
  const palette = answers.customPalette ?? recapPalettes[answers.theme] ?? recapPalettes.lime;
  const [accent,dark,muted] = palette;
  const calendarColors = recapCalendarColors(accent);
  const white = '#f8f8ed';
  const stats = recapStats(activity,tag);
  const {months,daysByMonth,activeDays,longestStreak,streakStart,streakEnd,topDay,highest,peak,peakMonth,
    consistencyPct,avgPerActiveDay,peakMultiplier} = stats;
  const style = answers.transitions || 'magic';
  const transitionFor = (sceneId,preferred) => {
    if (style === 'snappy') return {type:'crossfade',duration:6};
    if (style === 'cinematic') {
      if (sceneId === 'highlight' || sceneId === 'streak') return {type:'magic-move',duration:15};
      return {type:preferred === 'wipe-reveal' ? 'wipe-reveal' : 'zoom-through',duration:15,accent};
    }
    return {type:preferred,duration:preferred === 'magic-move' ? 14 : 13,accent};
  };

  const text = (name,value,y,size,color,from=0,extra={}) => {
    const x = extra.x ?? margin;
    const avail = extra.maxWidth ?? Math.max(60,width-margin-x);
    const ems = Math.max(0.8,estimateTextWidth(value,1,false));
    const fontSize = Math.min(size,Math.floor(avail/(ems*1.06)));
    return {kind:'text',name,text:value,x,y,height:fontSize,fontSize,font:'bold '+fontSize+'px '+recapSansFont,
      color,from,maxWidth:avail,entrance:'rise',...extra};
  };
  const rect = (name,x,y,width,height,color,from=0,extra={}) => ({kind:'shape',name,x,y,width,height,color,radius:0,from,...extra});
  function scene(id,name,background,layers,transition) {
    return {id,name,composition:'Blank',background,...(transition && {transition}),layers};
  }
  const handle = '@'+activity.username;
  const fraction = n => Math.round(height*n);
  const calendarLayout = {w:width,m:margin,p:portrait,colors:calendarColors,locale:tag};
  const openingMeta = fraction(portrait ? .11 : .10);
  // Keep the last row above the controls in the landscape player.
  const openingCalendar = recapCalendarLayers(activity,{...calendarLayout,top:fraction(portrait ? .43 : .52)});
  const inStreak = date => streakStart !== undefined && date >= streakStart && date <= streakEnd;
  const activeDates = new Set(activity.cells.filter(cell => cell.count > 0).map(cell => cell.date));
  const streakCalendar = recapCalendarLayers(activity,{...calendarLayout,top:fraction(portrait ? .41 : .48),showMonths:true,
    focus:{legend:[['Streak day',t.legendStreakDay,accent],['Start / end',t.legendStartEnd,white]],color:cell => {
      if (cell.date === streakStart || cell.date === streakEnd) return white;
      return inStreak(cell.date) ? accent : calendarColors[cell.count > 0 ? 1 : 0];
    }}});
  const activeCalendar = recapCalendarLayers(activity,{...calendarLayout,top:fraction(portrait ? .43 : .46),showMonths:true,
    focus:{legend:[['Active day',t.legendActiveDay,calendarColors[2]],['Peak month',t.legendPeakMonth,accent]],color:cell => {
      if (!cell.count) return calendarColors[0];
      return Number(cell.date.slice(5,7))-1 === peakMonth ? accent : calendarColors[2];
    }}});
  const streakDatesY = fraction(portrait ? .32 : .38);
  const streakDates = streakStart ? [
    text('Start date',formatMessage(t.startDateLabel,{date:formatRecapShortDate(streakStart,tag)}),streakDatesY,25,dark,7,{entrance:'none',maxWidth:inner*.52}),
    text('End date',formatMessage(t.endDateLabel,{date:formatRecapShortDate(streakEnd,tag)}),streakDatesY,25,dark,7,{x:margin+inner*.55,maxWidth:inner*.45,entrance:'none'}),
  ] : [text('Streak status',t.noContributionsThisYear,streakDatesY,25,dark,7,{entrance:'none'})];
  const monthX = portrait ? margin : margin+inner*.64;
  const barWidth = inner/12;
  const bars = months.map((count,i) => {
    const h = Math.max(4,Math.round(count/Math.max(1,highest)*fraction(.23)));
    return {...rect('Month '+(i+1),margin+i*barWidth,fraction(.82)-h,barWidth-6,h,count && count === highest ? dark : muted,4+i*2,
      {radius:3,magicId:'bar-'+i}),entrance:'grow-up'};
  });
  const seconds = [30,60,90].includes(Number(answers.length)) ? Number(answers.length) : 60;
  const frames = seconds*fps;

  function periodClip(firstMonth,span) {
    const monthly = months.slice(firstMonth,firstMonth+span);
    const total = monthly.reduce((sum,count) => sum+count,0);
    const counts = span === 1 ? daysByMonth[firstMonth] : monthly;
    const name = span === 1
      ? formatRecapMonthLong(activity.year,firstMonth,tag)
      : formatMessage(t.sceneQuarter,{n:firstMonth/3+1});
    const range = span === 1
      ? t.dailyContributions
      : formatRecapMonthLong(activity.year,firstMonth,tag)+' – '+formatRecapMonthLong(activity.year,firstMonth+2,tag);
    const scale = Math.max(1,...counts);
    const slot = inner/Math.max(1,counts.length);
    const chart = counts.map((count,i) => {
      const h = Math.max(3,Math.round(fraction(.25)*count/scale));
      return {...rect('Bar '+(i+1),margin+i*slot,fraction(.81)-h,Math.max(1,slot-5),h,count ? accent : muted,4+i,{radius:2,magicId:'pbar-'+i}),entrance:'grow-up'};
    });
    return scene('period-'+firstMonth,name,dark,[
      text('Period',name.toUpperCase()+'  /  '+activity.year,fraction(.09),26,accent,0,{magicId:'period-eyebrow'}),
      text('Count',formatRecapNumber(total,tag),fraction(.19),108,white,0,{magicId:'period-count',entrance:'count-up',countTo:total,countLocale:tag}),
      text('Metric',t.contributionsLower,fraction(.44),32,white,0,{magicId:'period-metric'}),...chart,
      text('Chart label',range,fraction(.86),20,accent,0,{magicId:'period-range'})],
      transitionFor('period-'+firstMonth,'magic-move'));
  }

  const extended = [];
  if (seconds >= 60) {
    const totals = enWeekdayNames.map(() => 0);
    const weeks = [];
    for (const cell of activity.cells) {
      totals[cell.row] += cell.count;
      const week = weeks[cell.column] ??= {first:cell.date,last:cell.date,count:0};
      week.last = cell.date;
      week.count += cell.count;
    }
    const max = Math.max(...totals);
    const peakWeek = weeks.reduce((best,week) => week.count > (best?.count ?? 0) ? week : best,null);
    const formatDate = date => formatRecapShortDate(date,tag);
    const slot = inner/7;
    const weekdayChart = enWeekdayNames.flatMap((enDay,i) => {
      const h = Math.max(3,Math.round(fraction(.26)*totals[i]/Math.max(1,max)));
      return [{...rect(enDay,margin+i*slot,fraction(.78)-h,slot-6,h,totals[i] === max && max ? accent : muted,3*i,{radius:4}),entrance:'grow-up'},
        text('Axis '+enDay,formatRecapWeekdayShort(i,tag),fraction(.82),18,white,0,{x:margin+i*slot,maxWidth:slot-4})];
    });
    extended.push(scene('weekdays',t.sceneWeekdayRhythm,dark,[
      text('Heading',t.mostActiveWeekday,fraction(.08),24,accent),
      text('Peak weekday',max ? formatRecapWeekdayLong(totals.indexOf(max),tag) : t.noActivity,fraction(.20),74,white,0,{entrance:'scale-pop'}),
      text('Weekday total',formatMessage(t.contributionsInline,{count:formatRecapNumber(max,tag)}),fraction(.40),25,accent,4),...weekdayChart],
      transitionFor('weekdays','slide-left')));
    extended.push(scene('peak-week',t.sceneBusiestWeek,accent,[
      text('Heading',t.busiestCalendarWeek,fraction(.09),24,dark),
      text('Week total',formatRecapNumber(peakWeek?.count ?? 0,tag),fraction(.23),100,dark,0,{entrance:'count-up',countTo:peakWeek?.count ?? 0,countLocale:tag}),
      text('Metric',t.contributionsLower,fraction(.47),32,dark),
      text('Week dates',peakWeek ? formatDate(peakWeek.first)+' – '+formatDate(peakWeek.last) : t.noActiveWeek,fraction(.67),44,dark,8)],
      transitionFor('peak-week','zoom-through')));

    if (seconds === 90) {
      const active = activity.cells.filter(cell => cell.count > 0);
      const position = date => margin+(inner-12)*activity.cells.findIndex(c => c.date===date)/Math.max(1,activity.cells.length-1);
      const firstX = active.length ? position(active[0].date) : margin;
      const lastX = active.length ? position(active.at(-1).date) : margin;
      extended.push(scene('bookends',t.sceneBookends,accent,[
        text('Heading',t.firstContribution,fraction(.09),24,dark),
        text('First day',active.length ? formatDate(active[0].date) : t.noActivity,fraction(.21),76,dark),
        rect('Year axis',margin,fraction(.50),inner,4,muted,0,{radius:2}),
        {...rect('Active period',firstX,fraction(.50),lastX-firstX,4,dark,5,{radius:2}),entrance:'grow-right'},
        ...[firstX,lastX].filter(() => active.length).map((x,i) => ({...rect('Date marker '+i,x,fraction(.5)-4,12,12,dark,6+i*4),radius:6})),
        text('Label',t.latestContribution,fraction(.58),24,dark,4),
        text('Last day',active.length ? formatDate(active.at(-1).date) : t.noActivity,fraction(.69),76,dark,8)],
        transitionFor('bookends','slide-up')));
      let cumulative = 0;
      const milestones = [];
      for (const {count,date} of active) {
        cumulative += count;
        while (milestones.length < 4 && cumulative*4 >= activity.total*(milestones.length+1)) {
          const position = milestones.length;
          const y = fraction(.33+position*.135);
          milestones.push([
            text('Milestone '+position,(position+1)*25+'%',y,34,accent,position*5,{maxWidth:inner*.34}),
            text('Reached '+position,formatDate(date),y,34,white,position*5,{x:margin+inner*.37,maxWidth:inner*.63}),
            rect('Progress track',margin,y+42,inner,5,muted,0,{radius:3}),
            {...rect('Cumulative share',margin,y+42,inner*(position+1)/4,5,accent,position*5,{radius:3}),entrance:'grow-right'},
          ]);
        }
      }
      extended.push(scene('milestones',t.sceneMilestones,dark,[
        text('Heading',t.contributionMilestones,fraction(.08),24,accent),
        text('Subtitle',t.milestonesSubtitle,fraction(.19),28,white),
        ...milestones.flat(),...(!active.length ? [text('Empty',t.noMilestones,fraction(.45),35,white)] : [])],
        transitionFor('milestones','magic-move')));
    }
  }

  const periods = seconds === 90 ? Array.from({length:12},(_,i) => periodClip(i,1)) :
    seconds === 60 ? [0,3,6,9].map(month => periodClip(month,3)) : [];
  const dailySummary = avgPerActiveDay
    ? formatMessage(t.dailyPace,{avg:avgPerActiveDay,pct:consistencyPct})
    : t.readyNextCommit;
  const recordNote = peakMultiplier >= 1.5
    ? formatMessage(t.recordMultiplier,{multiplier:peakMultiplier})
    : t.recordPersonalBest;
  const streakLabel = formatMessage(longestStreak === 1 ? t.dayOne : t.dayMany,{count:formatRecapNumber(longestStreak,tag)});
  const streakSuffix = longestStreak === 1 ? t.dayOneSuffix : t.dayManySuffix;
  const activeDaysLabel = formatMessage(activeDays === 1 ? t.activeDayOne : t.activeDayMany,{count:formatRecapNumber(activeDays,tag)});
  const openingTitle = answers.title?.trim() || t.defaultOpeningTitle;

  const scenes = [
    scene('intro',t.sceneOpening,dark,[
      rect('Intro glow',-width*.1,-height*.15,width*1.2,height*.65,accent,0,
        {gradient:{type:'radial',colors:[blendHex(dark,accent,.2),dark]},opacity:.85}),
      text('Account',handle,openingMeta,26,accent,0,{magicId:'meta-handle',maxWidth:inner-80}),
      text('Year',String(activity.year),openingMeta,26,accent,0,{x:width-margin-64,maxWidth:68,magicId:'meta-year'}),
      text('Title',openingTitle,fraction(portrait ? .23 : .19),portrait ? 84 : 106,white,0,{magicId:'hero-title'}),
      ...openingCalendar]),
    scene('activity',t.sceneContributions,accent,[
      text('Year','GITHUB  /  '+activity.year,fraction(.09),24,dark,0,{magicId:'meta-year'}),
      text('Total',formatRecapNumber(activity.total,tag),fraction(.19),portrait ? 112 : 128,dark,0,
        {magicId:'hero-stat',entrance:'count-up',countTo:activity.total,countLocale:tag}),
      text('Metric',t.contributionsLower,fraction(.45),34,dark,3,{magicId:'hero-sub'}),
      text('Daily pace',dailySummary,fraction(portrait ? .52 : .53),portrait ? 19 : 21,blendHex(dark,muted,.25),6,{entrance:'fade'}),
      ...bars,
      text('Period',t.yearRange,fraction(.87),18,dark)],
      transitionFor('activity','magic-move')),
    ...recapGraphics(activity,width,height,calendarColors,palette,stats,transitionFor,tag),
    ...periods,
    ...extended,
    scene('record',t.sceneBusiestDay,dark,[
      rect('Record glow',width*.35,-height*.1,width*.8,height*.8,accent,0,
        {gradient:{type:'radial',colors:[blendHex(dark,accent,.22),dark]},opacity:.8}),
      text('Heading',t.busiestDayHeading,fraction(.09),25,accent,0,{magicId:'section-eyebrow'}),
      text('Date',topDay ? formatRecapShortDate(topDay.date,tag) : t.noActiveDays,fraction(.24),96,white,0,{entrance:'scale-pop'}),
      rect('Divider',margin,fraction(.51),inner,3,muted,3,{entrance:'grow-right',radius:2}),
      text('Count',formatMessage(t.contributionsInline,{count:formatRecapNumber(topDay?.count ?? 0,tag)}),fraction(.60),50,accent,6,
        {entrance:'count-up',countTo:topDay?.count ?? 0,countSuffix:t.contributionsCountSuffix,countLocale:tag}),
      text('Record note',recordNote,fraction(.75),22,blendHex(white,accent,.3),10,{entrance:'fade'})],
      transitionFor('record','wipe-reveal')),
    scene('streak',t.sceneLongestStreak,accent,[
      text('Heading',t.longestStreakHeading,fraction(.08),25,dark,0,{magicId:'section-eyebrow'}),
      text('Streak',streakLabel,fraction(.17),96,dark,0,
        {magicId:'hero-stat',entrance:'count-up',countTo:longestStreak,countSuffix:streakSuffix,countLocale:tag}),
      ...streakDates,...streakCalendar],
      transitionFor('streak','magic-move')),
    scene('highlight',t.sceneHighlights,dark,[
      rect('Ambient glow',-width*.1,-height*.1,width*1.2,height*.65,accent,0,
        {gradient:{type:'radial',colors:[blendHex(dark,accent,.2),dark]},opacity:.8,magicId:'outro-glow'}),
      text('Account',handle,fraction(.08),26,accent,0,{magicId:'meta-handle'}),
      text('Days',activeDaysLabel,fraction(.18),80,white,0,{magicId:'hero-stat',maxWidth:portrait ? inner : inner*.6}),
      text('Month label',t.mostActiveMonth,fraction(portrait ? .29 : .145),19,accent,4,{x:monthX,maxWidth:width-margin-monthX}),
      text('Month',peak,fraction(portrait ? .325 : .187),portrait ? 39 : 42,white,8,{x:monthX,maxWidth:width-margin-monthX}),
      ...activeCalendar],
      transitionFor('highlight','magic-move')),
    scene('outro',t.sceneEnding,dark,[
      rect('Outro glow',-width*.15,-height*.1,width*1.3,height*1.1,accent,0,
        {gradient:{type:'radial',colors:[blendHex(dark,accent,.28),dark]},opacity:.9,magicId:'outro-glow'}),
      text('Account',handle+'  /  '+activity.year,fraction(portrait ? .24 : .22),portrait ? 22 : 24,accent,0,{magicId:'meta-handle'}),
      text('Closing',answers.tagline?.trim() || formatMessage(t.seeYouNextYear,{year:activity.year+1}),fraction(portrait ? .35 : .34),portrait ? 66 : 86,white,3,{entrance:'scale-pop',magicId:'hero-title'}),
      rect('Closing bar',margin,fraction(portrait ? .54 : .57),Math.round(inner*.36),4,accent,7,{radius:2,entrance:'grow-right'}),
      text('Closing stats',activity.total > 0 ? formatMessage(t.closingStats,{total:formatRecapNumber(activity.total,tag),streak:longestStreak,persona:stats.persona.title}) : formatMessage(t.readyForNextYear,{year:activity.year+1}),fraction(portrait ? .60 : .64),portrait ? 19 : 22,blendHex(white,accent,.35),10,{entrance:'fade'}),
      text('Credit','GITHUB RECAP  ·  MOTIONSWIFT',fraction(portrait ? .86 : .84),portrait ? 14 : 16,blendHex(white,dark,.48),12,{entrance:'fade'})],
      transitionFor('outro','magic-move')),
  ];
  // Snap each cut to a frame and give the final clip the exact remaining time.
  const timeline = scenes.map((clip,index) => {
    const duration = Math.round((index+1)*frames/scenes.length)-Math.round(index*frames/scenes.length);
    const includes = clip.id === 'streak' ? inStreak : clip.id === 'highlight' ? date => activeDates.has(date) : undefined;
    const transitionOffset = index > 0 && clip.transition?.type && clip.transition.type !== 'none'
      ? Math.min(Math.floor(duration/3),clip.transition.duration ?? 12) : 0;
    const highlights = recapCalendarHighlights(clip.layers,duration,fps,accent,includes,transitionOffset);
    const layers = [...clip.layers,...highlights].map((layer,i) => ({...layer,id:clip.id+'-'+i,expressions:{},
      duration:layer.duration ?? Math.max(1,duration-layer.from)}));
    return {...clip,duration,layers};
  });
  return {version:1,id:'github-recap',revision:0,playhead:0,locale:tag,name:activity.username+' — GitHub Recap '+activity.year+' ('+seconds+'s)',
    width,height,fps,frames,scenes:timeline,assets:[]};
}
