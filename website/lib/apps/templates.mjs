const base = {schemaVersion:1, fps:30, seconds:6};
const scene = {kind:'neon',text:'OPEN',caption:'',color:'#fc65b9',background:'#0c071c',glow:70,fontSize:150,motion:'pulse'};

export const neonApp = {
  ...base, title:'Neon Sign', description:'Create a glowing animated sign with your own text.',
  orientations:['landscape'],scene,
  steps:[{id:'personalize',title:'Personalize your sign',next:null,fields:[
    {id:'text',type:'TextField',label:'Sign text',initial:'OPEN',required:true},
    {id:'glow',type:'Slider',label:'Glow',initial:70,min:0,max:100,step:1},
  ]}],
  bindings:[{field:'text',target:'text'},{field:'glow',target:'glow'}],
};

export const wrapId = 'github-year-wrap';
export function yearWrapDefinition(soundtrack) {
  return {
    ...base,seconds:9,title:'GitHub Year Wrap',description:'Turn a year of GitHub activity into a shareable video.',
    orientations:['portrait','landscape'],
    scene:{...scene,kind:'github-wrap',color:'#8cf5ae',background:'#081610',caption:'GITHUB YEAR WRAP',fontSize:94,motion:'rise'},
    steps:[
      {id:'account',title:'Find your GitHub account',next:'year',fields:[
        {id:'username',type:'TextField',label:'GitHub username',initial:'',required:true}],
        lookup:{type:'github-profile',username:'username'}},
      {id:'year',title:'Choose a year',next:'shape',fields:[
        {id:'year',type:'TextField',label:'Year',initial:String(new Date().getUTCFullYear()-1),required:true}],
        lookup:{type:'github-year',username:'username',year:'year'}},
      {id:'shape',title:'Choose a video shape',next:'preview',fields:[
        {id:'shape',type:'Choice',label:'Video shape',initial:'portrait',options:[
          {value:'portrait',label:'Portrait (9:16)'},{value:'landscape',label:'Landscape (16:9)'},
        ]}]},
      {id:'preview',title:'Preview your Year Wrap',next:null,fields:[]},
    ],
    bindings:[{field:'shape',target:'orientation'}],
    ...(soundtrack && {soundtrack}),
  };
}

export function calendarCells(year,weeks=[]) {
  const jan = Date.UTC(year,0,1);
  const offset = new Date(jan).getUTCDay();
  const cells = Array.from({length:Math.round((Date.UTC(year+1,0,1)-jan)/86400000)}, (_,index) => ({
    date:new Date(jan+index*86400000).toISOString().slice(0,10),column:Math.floor((index+offset)/7),row:(index+offset)%7,
  }));
  const days = new Map(weeks.flat().map(day => [day.date,day]));
  return cells.map(cell => {
    const day = days.get(cell.date);
    return {...cell,count:day?.count ?? 0,...(day?.level != null && {level:day.level})};
  });
}

// Representative lookup results for reviewing a Year Wrap before a visitor enters an account.
export function reviewLookupResults() {
  const year = 2024;
  const cells = calendarCells(year);
  cells.forEach((cell,i) => {cell.count = i % 5 === 0 ? i%16 : 0;});
  return {profile:{login:'sample-developer'},activity:{year,cells,total:cells.reduce((sum,cell) => sum+cell.count,0)}};
}

export function drawApp(canvas,project,results,frame) {
  const ctx = canvas.getContext('2d');
  const {width,height,values:v} = project;
  const t = frame/project.frames;
  ctx.save();
  ctx.fillStyle = v.background;
  ctx.fillRect(0,0,width,height);
  const gradient = ctx.createRadialGradient(width*.50,height*.38,0,width*.50,height*.45,height*.73);
  gradient.addColorStop(0,v.color+'25');
  gradient.addColorStop(1,v.background+'00');
  ctx.fillStyle = gradient;
  ctx.fillRect(0,0,width,height);
  if (v.kind === 'github-wrap') drawWrap(ctx,project,results,t);
  else drawNeon(ctx,project,t);
  ctx.restore();
}

function drawNeon(ctx,{width:w,height:h,values:v},t) {
  ctx.strokeStyle = v.color+'17';
  ctx.lineWidth = 1;
  for (let y=0;y<h;y+=35) {
    ctx.beginPath();
    ctx.moveTo(0,y);
    ctx.lineTo(w,y);
    ctx.stroke();
  }
  const pulse = v.motion === 'pulse' ? .8 + .2*Math.cos(t*4*Math.PI) : 1;
  const center = h*.48 + (v.motion === 'rise' ? 32*Math.cos(t*2*Math.PI) : 0);
  ctx.lineWidth = 3;
  ctx.strokeStyle = v.color+'83';
  ctx.shadowColor = v.color;
  ctx.shadowBlur = v.glow*.48*pulse;
  ctx.beginPath();
  ctx.roundRect(w*.10,center-h*.21,w*.8,h*.42,32);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 '+v.fontSize+'px monospace';
  ctx.fillStyle = '#fff0fa';
  ctx.shadowBlur = v.glow*.65*pulse;
  if (v.glow) {
    ctx.strokeStyle = v.color;
    ctx.lineWidth = 6;
    ctx.strokeText(v.text,w/2,center,w*.71);
  }
  ctx.fillText(v.text,w/2,center,w*.71);
  ctx.shadowBlur = 0;
  ctx.font = '500 24px monospace';
  ctx.fillStyle = v.color;
  if (v.caption) ctx.fillText(v.caption,w/2,center+h*.31,w*.8);
}

function drawWrap(ctx,{width:w,height:h,values:v},results,t) {
  const {profile,activity} = results;
  if (!profile || !activity) return;
  const portrait = h>w;
  const x = portrait ? 66 : 90;
  const top = portrait ? 135 : 100;
  const base = portrait ? 760 : 448;
  const width = w-x*2;
  ctx.textBaseline = 'middle';
  const text = (value,y,font,color,max=width) => {
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.fillText(value,x,y,max);
  };
  text(v.caption,top,'700 24px monospace',v.color);
  text('@'+profile.login,top+(portrait?105:84),'800 '+(portrait?74:88)+'px sans-serif','#effff3');
  text(String(activity.year),top+(portrait?220:171),'700 46px monospace',v.color);
  text(activity.total.toLocaleString('en-US'),top+(portrait?398:262),'800 '+v.fontSize+'px sans-serif','#effff3');
  text('contributions',top+(portrait?467:316),'500 29px sans-serif','#c1e0cb');

  const gap = portrait ? 2 : 3;
  const size = Math.floor((width-53*gap)/54);
  const rowHeight = portrait ? size*2+gap : size+gap;
  for (const {column,row,count} of activity.cells) {
    const brightness = count > 0 ? Math.min(1,.42+Math.log2(count+1)/8) : .15;
    ctx.globalAlpha = column > t*110 ? brightness*.66 : brightness;
    ctx.fillStyle = v.color;
    ctx.fillRect(x+column*(size+gap),base+row*rowHeight,size,portrait?rowHeight-gap:size);
  }
  ctx.globalAlpha = 1;
  text('JAN',base+rowHeight*7+24,'600 17px monospace','#a0c3ae');
  ctx.textAlign = 'right';
  ctx.fillText('DEC',x+53*(size+gap),base+rowHeight*7+24);
}
