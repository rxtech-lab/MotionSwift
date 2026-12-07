import {ImageResponse} from 'next/og';
import {branch, date, highlight} from './compare.mjs';

const clip = (value, max) => value.length > max ? value.slice(0,max - 1) + '…' : value;
export async function preview(run, baseline, comparison = false) {
  const headline = comparison ? highlight(baseline,run) : run.headline;
  const context = comparison ? branch(baseline) + ' → ' + branch(run) : branch(run);
  const image = new ImageResponse(<div style={{width:'100%',height:'100%',display:'flex',flexDirection:'column',justifyContent:'space-between',
    padding:'52px 62px',backgroundColor:'#102e37',color:'white',fontFamily:'sans-serif'}}>
    <div style={{display:'flex',justifyContent:'space-between',fontSize:26,color:'#a6e6ca'}}><span>MotionSwift / Benchmarks</span><span>{context}</span></div>
    <div style={{display:'flex',flexDirection:'column'}}><div style={{fontSize:42,marginBottom:20}}>{clip(run.title,64)}</div>
      <div style={{fontSize:26,color:'#cedfdd'}}>{clip(headline.label ?? 'Measurements',72)}</div>
      <div style={{fontSize:48,color:'#a6e6ca',marginTop:12}}>{clip(headline.text,68)}</div>
      {headline.left && <div style={{fontSize:26,marginTop:12}}>{headline.left + ' → ' + headline.right}</div>}</div>
    <div style={{display:'flex',fontSize:24,justifyContent:'space-between',borderTop:'2px solid #52746f',paddingTop:18}}>
      <span>{(comparison ? baseline.testedSha.slice(0,7) + ' → ' : '') + run.testedSha.slice(0,7) + ' · ' + run.workflowOutcome}</span><span>{date(run.measuredAt)}</span></div>
  </div>, {width:1200,height:630,headers:{'Cache-Control':'public, max-age=31536000, immutable'}});
  return new Response(await image.arrayBuffer(), {headers:image.headers});
}
