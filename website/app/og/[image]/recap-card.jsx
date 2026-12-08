import {glyphs} from '@/compositions/hero-scene';

// Share card for /examples/github-recap: the title is spelled in contribution-calendar
// tiles (5×7 glyphs fit a calendar's 7 weekday rows), above a video timeline.
const accent = '#d6ff61';
const ground = '#161b22';
const tile = 15, gap = 4, pitch = tile+gap, columns = 56;

function mix(t) {
  const channel = i => {
    const a = parseInt(accent.slice(1+i*2,3+i*2),16), b = parseInt(ground.slice(1+i*2,3+i*2),16);
    return Math.round(b+(a-b)*t).toString(16).padStart(2,'0');
  };
  return '#'+channel(0)+channel(1)+channel(2);
}
const levels = ['#0c1016',mix(.08),mix(.14),mix(.24)];
function noise(x,y,seed) {
  let h = Math.imul(x+1,374761393)^Math.imul(y+1,668265263)^Math.imul(seed,1442695041);
  h = Math.imul(h^(h>>>13),1274126177);
  return ((h^(h>>>16))>>>0)%100;
}

function band(word,seed) {
  const lit = new Set();
  [...word].forEach((letter,index) => glyphs[letter].forEach((row,y) => [...row].forEach((bit,x) => {
    if (bit === '1') lit.add((1+index*6+x)+':'+y);
  })));
  const rows = Array.from({length:7},(_,y) => Array.from({length:columns},(_,x) => {
    if (lit.has(x+':'+y)) return {on:true};
    // Keep a quiet halo around each glyph so the wordmark reads at thumbnail size.
    const near = [-1,0,1].some(dx => [-1,0,1].some(dy => lit.has((x+dx)+':'+(y+dy))));
    if (near) return {color:levels[0]};
    const n = noise(x,y,seed);
    return {color:levels[n < 55 ? 0 : n < 80 ? 1 : n < 94 ? 2 : 3]};
  }));
  return <div style={{display:'flex',flexDirection:'column',gap}}>
    {rows.map((row,y) => <div key={y} style={{display:'flex',gap}}>
      {row.map((cell,x) => <div key={x} style={{width:tile,height:tile,borderRadius:3,
        backgroundColor:cell.on ? accent : cell.color,...(cell.on && {boxShadow:'0 0 10px rgba(214,255,97,.55)'})}}/>)}
    </div>)}
  </div>;
}

export function RecapCard({width,height}) {
  const mono = {letterSpacing:2};
  return <div style={{display:'flex',flexDirection:'column',justifyContent:'space-between',position:'relative',
    width,height,padding:'50px 64px 48px',backgroundColor:'#05070a',color:'#eef1f4',overflow:'hidden'}}>
    <div style={{display:'flex',position:'absolute',left:0,top:0,width,height,
      backgroundImage:'radial-gradient(circle at 88% 8%, rgba(214,255,97,.22), rgba(214,255,97,0) 42%), radial-gradient(circle at 0% 0%, rgba(56,139,253,.16), rgba(56,139,253,0) 40%)'}}/>

    <div style={{display:'flex',alignItems:'center',justifyContent:'space-between'}}>
      <div style={{display:'flex',alignItems:'center',gap:10,padding:'7px 16px 7px 13px',borderRadius:999,
        border:'1px solid rgba(214,255,97,.35)',backgroundColor:'rgba(214,255,97,.08)',color:accent,fontSize:17,...mono}}>
        <div style={{width:9,height:9,borderRadius:2,backgroundColor:accent}}/>YEAR IN REVIEW
      </div>
      <div style={{display:'flex',alignItems:'center',gap:10,fontSize:22,color:'#c9d1d9'}}>
        <svg width="26" height="26" viewBox="0 0 24 24" fill="#eef1f4"><path d="M12 .5a11.5 11.5 0 0 0-3.64 22.41c.58.11.79-.25.79-.56v-2c-3.2.7-3.88-1.37-3.88-1.37-.53-1.33-1.28-1.69-1.28-1.69-1.05-.71.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.56-.29-5.25-1.28-5.25-5.69 0-1.26.45-2.29 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.8 1.19 1.83 1.19 3.09 0 4.42-2.7 5.39-5.26 5.68.41.36.78 1.06.78 2.14v3.17c0 .31.21.68.8.56A11.5 11.5 0 0 0 12 .5Z"/></svg>
        MotionSwift
      </div>
    </div>

    <div style={{display:'flex',flexDirection:'column',gap:20}}>
      {band('GITHUB',1)}
      {band('RECAP',2)}
    </div>

    <div style={{display:'flex',alignItems:'flex-end',justifyContent:'space-between',gap:40}}>
      <div style={{display:'flex',flexDirection:'column',gap:10}}>
        <div style={{fontSize:40,letterSpacing:-1.2,color:'#ffffff'}}>Your year in code, cut into a film.</div>
        <div style={{fontSize:20,color:'#8b949e'}}>30, 60 or 90-second recaps · rendered in your browser</div>
      </div>
      <div style={{display:'flex',alignItems:'center',gap:14,padding:'10px 18px 10px 10px',borderRadius:999,
        border:'1px solid rgba(240,246,252,.12)',backgroundColor:'rgba(22,27,34,.9)'}}>
        <div style={{display:'flex',alignItems:'center',justifyContent:'center',width:40,height:40,borderRadius:999,backgroundColor:'#ffffff'}}>
          <svg width="16" height="16" viewBox="0 0 16 16"><path d="M4 2.5v11l9-5.5z" fill="#0d1117"/></svg>
        </div>
        <div style={{display:'flex',width:150,height:5,borderRadius:999,backgroundColor:'rgba(255,255,255,.14)'}}>
          <div style={{display:'flex',width:96,height:5,borderRadius:999,backgroundColor:accent}}/>
        </div>
        <div style={{fontSize:16,color:'#8b949e',...mono,letterSpacing:0}}>0:38 / 1:00</div>
      </div>
    </div>
  </div>;
}
