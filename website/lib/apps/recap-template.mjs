import {calendarCells} from './templates.mjs';
import {recapCalendarColors,recapCalendarHighlights,recapCalendarLayers,recapGraphics} from './recap-graphics.mjs';

const fps = 24;
const monthName = new Intl.DateTimeFormat('en',{month:'long',timeZone:'UTC'});
const dayName = new Intl.DateTimeFormat('en',{month:'short',day:'numeric',timeZone:'UTC'});
export const recapMusic = {url:'/github-recap/commit-rhythm.mp3',start:0,trimStart:0,trimEnd:90,fadeIn:.08,fadeOut:.6};
export const recapFields = [
  {id:'length',type:'Choice',label:'Video length',initial:'60',options:[
    {label:'30 seconds',value:'30',description:'Contribution map, activity breakdown and repository highlights'},
    {label:'1 minute',value:'60',description:'Quarterly totals, weekday patterns and busiest week'},
    {label:'1 minute 30 seconds',value:'90',description:'Monthly charts, first and latest contributions, and milestones'}]},
  {id:'title',type:'TextField',label:'Opening title',initial:'Year in code',maxLength:24},
  {id:'theme',type:'Choice',label:'Palette',initial:'lime',options:[
    {label:'Lime',value:'lime'},{label:'Orchid',value:'orchid'},{label:'Glacier',value:'glacier'}]},
  {id:'format',type:'Choice',label:'Video shape',initial:'landscape',options:[
    {label:'Landscape · 16:9',value:'landscape'},{label:'Portrait · 9:16',value:'portrait'}]},
  {id:'music',type:'Choice',label:'Soundtrack',initial:'on',options:[
    {label:'Commit Rhythm',value:'on'},{label:'Silent',value:'off'}]},
];

export const recapPalettes = {
  lime:['#d6ff61','#17221b','#344734'],
  orchid:['#efb6ff','#281f2d','#57415f'],
  glacier:['#93e4ff','#152532','#314d60'],
};
export const recapDefaults = Object.fromEntries(recapFields.map(field => [field.id,field.initial]));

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
  return {username:'octocat',year,cells,total,mix:{commits:total-issues-reviews-pullRequests,issues,reviews,pullRequests},
    repositories:[
      {name:'octocat/orbit-studio',language:'Swift',color:'#f05138',stars:128,commitDays:83,pullRequests:34},
      {name:'octocat/pixel-lab',language:'TypeScript',color:'#3178c6',stars:76,commitDays:57,pullRequests:19,issues:8},
      {name:'octocat/atlas',language:'Rust',color:'#dea584',stars:42,commitDays:31,reviews:12},
    ]};
}

export function recapStats(activity) {
  const months = Array(12).fill(0);
  const daysByMonth = Array.from({length:12},() => []);
  let activeDays = 0, streak = 0, longestStreak = 0;
  let topDay, runStart, previousActiveDay, streakStart, streakEnd;
  for (const {date,count} of activity.cells) {
    const month = Number(date.slice(5,7))-1;
    months[month] += count;
    daysByMonth[month].push(count);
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
  const highest = Math.max(...months);
  const peakMonth = highest ? months.indexOf(highest) : -1;
  const peak = peakMonth >= 0 ? monthName.format(Date.UTC(activity.year,peakMonth,1)) : 'No activity';
  return {months,daysByMonth,activeDays,longestStreak,streakStart,streakEnd,topDay,highest,peak,peakMonth};
}

export function recapProject(activity,answers) {
  const portrait = answers.format === 'portrait';
  const width = portrait ? 540 : 960, height = portrait ? 960 : 540;
  const margin = Math.round(width*.065), inner = width-margin*2;
  const [accent,dark,muted] = recapPalettes[answers.theme];
  const calendarColors = recapCalendarColors(accent);
  const white = '#f8f8ed';
  const {months,daysByMonth,activeDays,longestStreak,streakStart,streakEnd,topDay,highest,peak,peakMonth} = recapStats(activity);
  const text = (name,value,y,size,color,from=0) => {
    const fontSize = Math.min(size,Math.floor(inner/(Math.max(1,[...value].length)*.86)));
    return {kind:'text',name,text:value,x:margin,y,height:fontSize,fontSize,font:'bold '+fontSize+'px sans-serif',color,from,entrance:'rise'};
  };
  const rect = (name,x,y,width,height,color,from=0) => ({kind:'shape',name,x,y,width,height,color,radius:0,from});
  function scene(id,name,background,layers) {
    return {id,name,composition:'Blank',background,layers};
  }
  const handle = '@'+activity.username;
  const fraction = n => Math.round(height*n);
  const calendarLayout = {w:width,m:margin,p:portrait,colors:calendarColors};
  const openingMeta = fraction(portrait ? .11 : .10);
  // Keep the last row above the controls in the landscape player.
  const openingCalendar = recapCalendarLayers(activity,{...calendarLayout,top:fraction(portrait ? .43 : .52)});
  const inStreak = date => streakStart !== undefined && date >= streakStart && date <= streakEnd;
  const activeDates = new Set(activity.cells.filter(cell => cell.count > 0).map(cell => cell.date));
  const streakCalendar = recapCalendarLayers(activity,{...calendarLayout,top:fraction(portrait ? .41 : .48),showMonths:true,
    focus:{legend:[['Streak day',accent],['Start / end',white]],color:cell => {
      if (cell.date === streakStart || cell.date === streakEnd) return white;
      return inStreak(cell.date) ? accent : calendarColors[cell.count > 0 ? 1 : 0];
    }}});
  const activeCalendar = recapCalendarLayers(activity,{...calendarLayout,top:fraction(portrait ? .43 : .46),showMonths:true,
    focus:{legend:[['Active day',calendarColors[2]],['Peak month',accent]],color:cell => {
      if (!cell.count) return calendarColors[0];
      return Number(cell.date.slice(5,7))-1 === peakMonth ? accent : calendarColors[2];
    }}});
  const streakDatesY = fraction(portrait ? .32 : .38);
  const streakDates = streakStart ? [
    {...text('Start date','Start · '+dayName.format(new Date(streakStart)),streakDatesY,25,dark,7),entrance:'none'},
    {...text('End date','End · '+dayName.format(new Date(streakEnd)),streakDatesY,25,dark,7),x:margin+inner*.55,entrance:'none'},
  ] : [{...text('Streak status','No contributions this year',streakDatesY,25,dark,7),entrance:'none'}];
  const monthX = portrait ? margin : margin+inner*.64;
  const barWidth = inner/12;
  const bars = months.map((count,i) => {
    const h = Math.max(4,Math.round(count/Math.max(1,highest)*fraction(.23)));
    return {...rect('Month '+(i+1),margin+i*barWidth,fraction(.82)-h,barWidth-6,h,count && count === highest ? dark : muted,4+i*2),entrance:'grow-up'};
  });
  const seconds = [30,60,90].includes(Number(answers.length)) ? Number(answers.length) : 60;
  const frames = seconds*fps;
  function periodClip(firstMonth,span) {
    const monthly = months.slice(firstMonth,firstMonth+span);
    const total = monthly.reduce((sum,count) => sum+count,0);
    const counts = span === 1 ? daysByMonth[firstMonth] : monthly;
    const name = span === 1 ? monthName.format(Date.UTC(activity.year,firstMonth,1)) : 'Quarter '+(firstMonth/3+1);
    const range = span === 1 ? 'Daily contributions' : monthName.format(Date.UTC(activity.year,firstMonth,1))+' – '+
      monthName.format(Date.UTC(activity.year,firstMonth+2,1));
    const scale = Math.max(1,...counts);
    const slot = inner/Math.max(1,counts.length);
    const chart = counts.map((count,i) => {
      const h = Math.max(3,Math.round(fraction(.25)*count/scale));
      return {...rect('Bar '+(i+1),margin+i*slot,fraction(.81)-h,Math.max(1,slot-5),h,count ? accent : muted,4+i),entrance:'grow-up'};
    });
    return scene('period-'+firstMonth,name,dark,[
      text('Period',name.toUpperCase()+'  /  '+activity.year,fraction(.09),26,accent),
      text('Count',total.toLocaleString('en-US'),fraction(.19),108,white),
      text('Metric','contributions',fraction(.44),32,white),...chart,
      text('Chart label',range,fraction(.86),20,accent)]);
  }

  const extended = [];
  if (seconds >= 60) {
    const weekdays = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
    const totals = weekdays.map(() => 0);
    const weeks = [];
    for (const cell of activity.cells) {
      totals[cell.row] += cell.count;
      const week = weeks[cell.column] ??= {first:cell.date,last:cell.date,count:0};
      week.last = cell.date;
      week.count += cell.count;
    }
    const max = Math.max(...totals);
    const peakWeek = weeks.reduce((best,week) => week.count > (best?.count ?? 0) ? week : best,null);
    const formatDate = date => dayName.format(new Date(date));
    const slot = inner/7;
    const weekdayChart = weekdays.flatMap((day,i) => {
      const h = Math.max(3,Math.round(fraction(.26)*totals[i]/Math.max(1,max)));
      return [{...rect(day,margin+i*slot,fraction(.78)-h,slot-6,h,totals[i] === max && max ? accent : muted,3*i),entrance:'grow-up'},
        {...text('Axis '+day,day.slice(0,3),fraction(.82),18,white),x:margin+i*slot}];
    });
    extended.push(scene('weekdays','Weekday rhythm',dark,[
      text('Heading','MOST ACTIVE WEEKDAY',fraction(.08),24,accent),
      text('Peak weekday',max ? weekdays[totals.indexOf(max)] : 'No activity',fraction(.20),74,white),
      text('Weekday total',max.toLocaleString('en-US')+' contributions',fraction(.40),25,accent,4),...weekdayChart]));
    extended.push(scene('peak-week','Busiest calendar week',accent,[
      text('Heading','BUSIEST CALENDAR WEEK',fraction(.09),24,dark),
      text('Week total',String(peakWeek?.count ?? 0),fraction(.23),100,dark),
      text('Metric','contributions',fraction(.47),32,dark),
      text('Week dates',peakWeek ? formatDate(peakWeek.first)+' – '+formatDate(peakWeek.last) : 'No active week',fraction(.67),44,dark,8)]));

    if (seconds === 90) {
      const active = activity.cells.filter(cell => cell.count > 0);
      const position = date => margin+(inner-12)*activity.cells.findIndex(c => c.date===date)/Math.max(1,activity.cells.length-1);
      const firstX = active.length ? position(active[0].date) : margin;
      const lastX = active.length ? position(active.at(-1).date) : margin;
      extended.push(scene('bookends','First and last contributions',accent,[
        text('Heading','FIRST CONTRIBUTION',fraction(.09),24,dark),
        text('First day',active.length ? formatDate(active[0].date) : 'No activity',fraction(.21),76,dark),
        rect('Year axis',margin,fraction(.50),inner,4,muted),
        {...rect('Active period',firstX,fraction(.50),lastX-firstX,4,dark,5),entrance:'grow-right'},
        ...[firstX,lastX].filter(() => active.length).map((x,i) => ({...rect('Date marker '+i,x,fraction(.5)-4,12,12,dark,6+i*4),radius:6})),
        text('Label','LATEST CONTRIBUTION',fraction(.58),24,dark,4),
        text('Last day',active.length ? formatDate(active.at(-1).date) : 'No activity',fraction(.69),76,dark,8)]));
      let cumulative = 0;
      const milestones = [];
      for (const {count,date} of active) {
        cumulative += count;
        while (milestones.length < 4 && cumulative*4 >= activity.total*(milestones.length+1)) {
          const position = milestones.length;
          const y = fraction(.33+position*.135);
          milestones.push([
            text('Milestone '+position,(position+1)*25+'%',y,34,accent,position*5),
            {...text('Reached '+position,formatDate(date),y,34,white,position*5),x:margin+inner*.37},
            rect('Progress track',margin,y+42,inner,5,muted),
            {...rect('Cumulative share',margin,y+42,inner*(position+1)/4,5,accent,position*5),entrance:'grow-right'},
          ]);
        }
      }
      extended.push(scene('milestones','Contribution milestones',dark,[
        text('Heading','CONTRIBUTION MILESTONES',fraction(.08),24,accent),
        text('Subtitle','Share of the year’s contributions',fraction(.19),28,white),
        ...milestones.flat(),...(!active.length ? [text('Empty','No milestones this year',fraction(.45),35,white)] : [])]));
    }
  }

  const periods = seconds === 90 ? Array.from({length:12},(_,i) => periodClip(i,1)) :
    seconds === 60 ? [0,3,6,9].map(month => periodClip(month,3)) : [];
  const scenes = [
    scene('intro','Opening',dark,[
      text('Account',handle,openingMeta,26,accent),
      {...text('Year',String(activity.year),openingMeta,26,accent),x:width-margin-60},
      text('Title',answers.title.trim() || 'Year in code',fraction(portrait ? .24 : .20),portrait ? 84 : 106,white),
      ...openingCalendar]),
    scene('activity','Contributions',accent,[
      text('Year','GITHUB  /  '+activity.year,fraction(.09),24,dark),
      text('Total',activity.total.toLocaleString('en-US'),fraction(.2),portrait ? 112 : 128,dark),
      text('Metric','contributions',fraction(.47),35,dark,3),...bars,
      text('Period','JAN  —  DEC',fraction(.87),18,dark)]),
    ...recapGraphics(activity,width,height,calendarColors),
    ...periods,
    ...extended,
    scene('record','Busiest day',dark,[
      text('Heading','BUSIEST DAY',fraction(.09),25,accent),
      text('Date',topDay ? dayName.format(new Date(topDay.date)) : 'No active days',fraction(.26),96,white),
      rect('Divider',margin,fraction(.52),inner,3,muted),
      text('Count',(topDay?.count ?? 0).toLocaleString('en-US')+' contributions',fraction(.65),50,accent,6)]),
    scene('streak','Longest streak',accent,[
      text('Heading','LONGEST STREAK',fraction(.08),25,dark),
      text('Streak',longestStreak+' '+(longestStreak === 1 ? 'day' : 'days'),fraction(.17),96,dark),
      ...streakDates,...streakCalendar]),
    scene('highlight','Highlights',dark,[
      text('Account',handle,fraction(.08),26,accent),
      text('Days',activeDays+' active '+(activeDays === 1 ? 'day' : 'days'),fraction(.18),80,white),
      {...text('Month label','MOST ACTIVE MONTH',fraction(portrait ? .29 : .145),19,accent,4),x:monthX},
      {...text('Month',peak,fraction(portrait ? .325 : .187),portrait ? 39 : 42,white,8),x:monthX},
      ...activeCalendar]),
  ];
  // Snap each cut to a frame and give the final clip the exact remaining time.
  const timeline = scenes.map((clip,index) => {
    const duration = Math.round((index+1)*frames/scenes.length)-Math.round(index*frames/scenes.length);
    const includes = clip.id === 'streak' ? inStreak : clip.id === 'highlight' ? date => activeDates.has(date) : undefined;
    const highlights = recapCalendarHighlights(clip.layers,duration,fps,accent,includes);
    const layers = [...clip.layers,...highlights].map((layer,i) => ({...layer,id:clip.id+'-'+i,expressions:{},
      duration:layer.duration ?? duration-layer.from}));
    return {...clip,duration,layers};
  });
  return {version:1,id:'github-recap',revision:0,playhead:0,name:activity.username+' — GitHub Recap '+activity.year+' ('+seconds+'s)',
    width,height,fps,frames,scenes:timeline,assets:[]};
}
