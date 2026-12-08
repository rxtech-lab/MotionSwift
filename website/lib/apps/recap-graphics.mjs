import {calendarCells} from './templates.mjs';

// Native MotionSwift layers keep the same chart geometry in playback and export.
const ink = '#f0f6fc', secondary = '#a7b1bc', outline = '#34404b';
const paper = '#0d1117', panel = '#161d25';
const greens = ['#232c36','#0e4429','#006d32','#26a641','#57d364'];
const monthNames = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

function label(name,text,x,y,fontSize,color=ink,{mono=false,maxWidth,from=0}={}) {
  return {kind:'text',name,text:String(text),x,y,fontSize,font:(mono ? '500 ' : 'bold ')+fontSize+'px '+(mono ? 'monospace' : 'sans-serif'),
    color,from,maxWidth};
}
function box(name,x,y,width,height,color,{radius=0,from=0,entrance}={}) {
  return {kind:'shape',name,x,y,width,height,color,radius,from,entrance};
}
function polygon(name,x,y,points,color,stroke,entrance,from=0) {
  return {kind:'shape',name,x,y,points,color,stroke,strokeWidth:2,entrance,from};
}
function card(x,y,w,h) {
  return [box('Panel border',x,y,w,h,outline,{radius:14}),box('Panel',x+1,y+1,w-2,h-2,panel,{radius:13})];
}
function chart(id,name,layers,background=paper) {return {id,name,composition:'Blank',background,layers};}

export function recapContributionLevel({count,level},peak) {
  return level ?? (count ? Math.min(4,1+Math.floor(4*count/Math.max(1,peak))) : 0);
}

function blend(from,to,weight) {
  const target = to.slice(1).match(/../g).map(channel => parseInt(channel,16));
  return '#'+from.slice(1).match(/../g).map((channel,index) => {
    const value = parseInt(channel,16);
    return Math.round(value+(target[index]-value)*weight).toString(16).padStart(2,'0');
  }).join('');
}

export function recapCalendarColors(accent) {
  return ['#1a2026',...[.28,.50,.76].map(weight => blend('#161b22',accent,weight)),accent];
}

export function recapCalendarLayers(activity,{w,m,p,top,colors,showMonths=false,focus}) {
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
    legendX = right-focus.legend.reduce((sum,[caption]) => sum+caption.length*8+25,0)+5;
    let x = legendX;
    for (const [caption,color] of focus.legend) {
      legend.push(box('Legend swatch '+caption,x,headingY+5,14,14,color,{radius:3}),
        label('Legend '+caption,caption,x+20,headingY+3,15,secondary));
      x += caption.length*8+25;
    }
  } else {
    legend.push(label('Legend low','Less',legendX,headingY+3,16,secondary),
      ...colors.map((color,i) => box('Intensity '+i,right-132+i*17,headingY+5,14,14,color,{radius:3})),
      label('Legend high','More',right-39,headingY+3,16,secondary));
  }
  const layers = [
    box('Calendar border',m,top,w-2*m,height,'#283038',{radius:22}),
    box('Calendar panel',m+1,top+1,w-2*m-2,height-2,paper,{radius:21}),
    label('Calendar caption','Contribution calendar',left,headingY,p ? 21 : 24,secondary,{maxWidth:legendX-left-15}),
    ...legend,
  ];
  groups.forEach((group,index) => {
    const firstColumn = group[0].column;
    const y = headingY+37+monthSpace+index*(groupHeight+groupGap);
    for (const cell of group) {
      const x = left+(cell.column-firstColumn)*step;
      if (monthSpace && cell.date.endsWith('-01')) {
        const month = monthNames[Number(cell.date.slice(5,7))-1];
        layers.push(label('Month '+month,month,x,y-monthSpace,14,secondary,{mono:true}));
      }
      const color = focus ? focus.color(cell) : colors[recapContributionLevel(cell,peak)];
      layers.push(box(cell.date,x,y+cell.row*step,size,size,color,{radius:Math.min(3,size/4)}));
    }
  });
  return layers;
}

export function recapCalendarHighlights(layers,duration,fps,accent,includes=()=>true) {
  const days = layers.filter(layer => /^\d{4}-\d{2}-\d{2}$/.test(layer.name) && includes(layer.name));
  if (!days.length) return [];
  const start = Math.round(fps*.17);
  const hold = Math.round(fps*.8);
  const pulseFrames = 5;
  // Stagger every date independently. The highlights overlap so each day gets a visible pulse.
  const step = (duration-start-hold-pulseFrames)/Math.max(1,days.length-1);
  const glow = blend(accent,'#ffffff',.65);
  return days.flatMap((day,i) => {
    const from = start+i*step;
    return [
      {...day,name:'Highlight '+day.name,x:day.x-1,y:day.y-1,width:day.width+2,height:day.height+2,
        radius:day.radius+1,color:glow,from,duration:1.5},
      {...day,name:'Fade '+day.name,color:blend(day.color,glow,.55),from:from+1.5,duration:1.5},
      {...day,name:'Tail '+day.name,color:blend(day.color,glow,.23),from:from+3,duration:pulseFrames-3},
    ];
  });
}

function calendar(activity,layout,colors) {
  const {w,h,m,p} = layout;
  const inner = w-2*m, metaY = h*(p ? .15 : .11);
  return chart('heatmap','Contribution calendar',[
    label('Account','@'+activity.username,m,metaY,21,secondary,{mono:true,maxWidth:inner-100}),
    label('Year',activity.year,w-m-58,metaY,23,colors[4],{mono:true}),
    label('Total',activity.total.toLocaleString('en-US')+' contributions',m,h*.21,p ? 47 : 56,ink,{maxWidth:inner}),
    ...recapCalendarLayers(activity,{...layout,top:h*(p ? .35 : .42),colors,showMonths:true}),
  ],'#080b0f');
}

const categories = [
  ['reviews','Reviews','#56d364'],['issues','Issues','#79c0ff'],
  ['pullRequests','Pull requests','#d2a8ff'],['commits','Commits','#ffb86c'],
];
function activityChart(activity,{w,h,m,p}) {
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
    label('Year','GITHUB  /  '+activity.year,m,h*.06,17,secondary,{mono:true}),
    label('Title','Activity overview',m,h*.118,p ? 39 : 47),
    ...card(...panels),
  ];
  for (const scale of [1,.75,.5,.25]) {
    layers.push(polygon('Guide '+scale,cx,cy,diamond(Array(4).fill(scale)),panel,outline));
  }
  layers.push(box('Horizontal axis',cx-r,cy,2*r,1,outline),box('Vertical axis',cx,cy-r,1,2*r,outline));
  if (total) layers.push(polygon('Activity mix',cx,cy,diamond(radial),'#225534',greens[4],'expand',3));
  categories.forEach(([key,name,color],i) => {
    const [dx,dy] = directions[i], edgeX = cx+dx*(r+6), edgeY = cy+dy*(r+6);
    const short = ['Reviews','Issues','PRs','Commits'][i];
    const labelWidth = short.length*8;
    layers.push(label('Axis '+key,short,dx<0 ? edgeX-labelWidth : dx>0 ? edgeX : edgeX-labelWidth/2,
      dy<0 ? edgeY-16 : dy>0 ? edgeY : edgeY-8,13,secondary,{mono:true}));
    if (pct[i]) layers.push(box('Vertex '+key,cx+dx*r*radial[i]-4,cy+dy*r*radial[i]-4,8,8,ink,{radius:4,from:26}));
    const x = p ? m : w*.56, y = (p ? 553 : 165)+i*(p ? 76 : 72), width = w-m-x-(p ? 0 : 18);
    const share = pct[i] > 0 && pct[i] < .01 ? '<1%' : Math.round(100*pct[i])+'%';
    layers.push(label('Type '+key,name,x,y,20,ink),
      label('Count '+key,amounts[i].toLocaleString('en-US')+' · '+share,x+width*.54,y+2,16,secondary,{mono:true,maxWidth:width*.46}),
      box('Track '+key,x,y+35,width,7,outline,{radius:3}));
    if (pct[i]) layers.push(box('Share '+key,x,y+35,width*pct[i],7,color,{radius:3,from:3+i*3,entrance:'grow-right'}));
  });
  return chart('mix','Activity overview',layers);
}

function repositoryCards(activity,{w,h,m,p}) {
  const repos = activity.repositories ?? [], inner = w-m*2;
  const layers = [
    label('Year','PUBLIC REPOSITORIES  /  '+activity.year,m,h*.06,17,secondary,{mono:true}),
    label('Title','Where you contributed',m,h*.12,p ? 39 : 46,ink,{maxWidth:inner}),
  ];
  const cardW = p ? inner : (inner-28)/3, cardH = p ? 207 : 283;
  const maxDays = Math.max(1,...repos.map(repo => repo.commitDays ?? 0));
  repos.forEach((repo,i) => {
    const x = p ? m : m+i*(cardW+14), y = p ? 203+i*(cardH+16) : 161;
    const px = x+18, usable = cardW-36, from = 3+i*4;
    const [owner,...path] = repo.name.split('/');
    layers.push(...card(x,y,cardW,cardH),
      label('Owner '+i,owner+' /',px,y+17,16,secondary,{mono:true,maxWidth:usable,from}),
      label('Repository '+i,path.join('/') || owner,px,y+44,p ? 28 : 23,ink,{maxWidth:usable,from}),
      box('Language color '+i,px,y+91,11,11,repo.color || '#87929d',{radius:6,from}),
      label('Language '+i,repo.language || 'Unspecified language',px+18,y+85,16,secondary,{maxWidth:usable*.65,from}),
      label('Stars '+i,'★ '+repo.stars.toLocaleString('en-US'),px+usable*.72,y+84,16,'#e9c468',{maxWidth:usable*.28,from}));
    const days = repo.commitDays;
    const detail = [[repo.pullRequests,'PRs'],[repo.issues,'issues'],[repo.reviews,'reviews']].filter(([count]) => count>0)
      .map(([count,unit]) => count+' '+unit).join('  ·  ');
    if (days) layers.push(label('Commit days '+i,days+' commit '+(days===1 ? 'day' : 'days'),px,y+(p ? 116 : 149),20,ink,{from}),
      box('Commit track '+i,px,y+(p ? 147 : 187),usable,8,outline,{radius:4}),
      box('Commit bar '+i,px,y+(p ? 147 : 187),usable*days/maxDays,8,greens[4],{radius:4,from,entrance:'grow-right'}));
    if (detail) layers.push(label('Contributions '+i,detail,px,y+cardH-38,15,secondary,{maxWidth:usable,from}));
  });
  if (!repos.length) layers.push(label('Empty','No public repository activity returned for this year.',m,h*.45,26,secondary,{maxWidth:inner}));
  return chart('repositories','Repository spotlight',layers);
}

export function recapGraphics(activity,width,height,colors) {
  const layout = {w:width,h:height,p:height>width,m:Math.round(width*.045)};
  const scenes = [calendar(activity,layout,colors)];
  if (activity.mix && Object.values(activity.mix).some(n => Number.isFinite(n))) scenes.push(activityChart(activity,layout));
  scenes.push(repositoryCards(activity,layout));
  return scenes;
}
