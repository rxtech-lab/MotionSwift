import fs from 'node:fs';
import path from 'node:path';
import {compatibilityReport} from './remotion-report.mjs';
import {captureReport} from './report-capture.mjs';

// Put the lyric gate and the real project first so comment truncation retains their timings.
// Full JSON stays in artifacts.
const out=path.resolve(process.argv[2]||'tests/reports/bench');
fs.mkdirSync(out, {recursive: true});
const env = process.env;
const compatibility = compatibilityReport(path.join(out, 'compatibility'), {
  baseSha: env.BASE_SHA, headSha: env.HEAD_SHA, job: env.COMPATIBILITY_RESULT || 'unavailable', download: env.COMPATIBILITY_DOWNLOAD,
});
// Preserve the short job's original input when replacing summary.md with the combined report.
const shortInput = path.join(out, 'summary.md');
if (fs.existsSync(shortInput) && !fs.readFileSync(shortInput, 'utf8').startsWith('<!-- motionswift-bench -->\n## Benchmark\n')) {
  fs.mkdirSync(path.join(out, 'short'), {recursive: true});
  fs.copyFileSync(shortInput, path.join(out, 'short/summary.md'));
}
const files=[['Lyric preview regression guard','lyrics/summary.md'],['Actual Test Film project','test-film/summary.md'],['3D scenes (three.js)','three/summary.md'],['30-frame clips','short/summary.md'],['300-frame clips','long/summary.md']];
const comments=[];
const sections=files.filter(([,file])=>fs.existsSync(path.join(out,file))).map(([title,file])=>{
  const text=fs.readFileSync(path.join(out,file),'utf8').split('<details>')[0];
  // Keep only render timings and failures in the PR; methodology and memory
  // measurements remain in the job summary and downloadable report.
  const lines=text.split('\n');
  if(file==='lyrics/summary.md') {
    comments.push(text.trim());
    return text;
  }
  if(file==='three/summary.md') {
    // The 3D table is already compact: Remotion vs each native engine with speedup and SSIM.
    comments.push(`<details><summary>${title}</summary>\n\n${lines.filter(line=>line.startsWith('|')||/^(Geometric|\*\*|❌|Error:)/.test(line)).join('\n')}\n\n</details>`);
    return text.replace(/^## .*$/m,`## ${title}`);
  }
  const start=lines.findIndex(line=>line.startsWith('| Fixture | Size |'));
  const table=[];
  if(start>=0) {
    for(const line of lines.slice(start)) {
      if(!line.startsWith('|'))break;
      const cells=line.split('|').slice(1,-1).map(cell=>cell.trim());
      table.push(`| ${[0,2,3,4,5,6,10,11].map(index=>cells[index]).join(' | ')} |`);
    }
  }
  const failures=lines.filter(line=>/^(?:❌|Error:)/.test(line));
  const unavailable=lines.some(line=>line.startsWith('**Hardware encoding unavailable'));
  const compact=[...table,...failures,unavailable?'Hardware encoding unavailable.':''].filter(Boolean).join('\n');
  comments.push(title==='Actual Test Film project'
    ?`### Test Film\n\n${compact}`
    :`<details><summary>${title}</summary>\n\n${compact}\n\n</details>`);
  return text.replace('<!-- motionswift-bench -->\n','').replace(/^## .*$/m,`## ${title}`);
});
const renderPass = sections.length > 0 && env.MEASUREMENT_RESULT === 'success' &&
  env.RENDER_DOWNLOAD !== 'failure' && (env.LYRIC_REQUIRED !== 'true' || env.LYRIC_RESULT === 'success');
const pass = renderPass && compatibility.pass;
const status = pass ? '✅ All benchmark jobs passed.' :
  `❌ Render measurements **${env.MEASUREMENT_RESULT || 'unavailable'}**, lyric preview **${env.LYRIC_RESULT || 'unavailable'}**, compatibility **${compatibility.pass ? 'passed' : 'failed'}**. See the workflow logs.`;
const absent = sections.length ? '' : '\nNo render benchmark summaries were downloaded.\n';
const header = `<!-- motionswift-bench -->\n## Benchmark\n\n${status}\n\n${compatibility.markdown}\n${absent}`;
fs.writeFileSync(path.join(out,'summary.md'),`${header}\n${sections.join('\n')}\nThe **bench-results** artifact contains the available raw results (compatibility/, test-film/results.json, three/results.json, results.json, long/results.json, and lyrics/results.json).\n`);
fs.writeFileSync(path.join(out,'comment.md'),`${header}\n${comments.join('\n\n')}\n\nRender benchmark video export times include startup and encoding. SSIM values appear in CPU / GPU / HW / Shared order. The full report is in **bench-results**.\n`);
fs.writeFileSync(path.join(out, 'verdict.json'), JSON.stringify({pass, renderPass, compatibilityPass: compatibility.pass}) + '\n');

if (env.CAPTURE_REPORT === 'true') {
  try {
    captureReport(out, env);
    if (env.GITHUB_OUTPUT) fs.appendFileSync(env.GITHUB_OUTPUT, 'report_ready=true\n');
  } catch (error) {
    // The required benchmark job retains its existing verdict even if publication has no usable input.
    console.error('Could not assemble the website report:', error.message);
  }
}
