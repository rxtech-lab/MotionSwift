import {Suspense} from 'react';
import {repository} from '../lib/db.mjs';
import './style.css';

export const metadata = {title:{default:'MotionSwift Benchmarks',template:'%s · MotionSwift'},description:'Render timings and benchmark history for MotionSwift.'};
export default function Layout({children}) {
  // Blocking document rendering keeps dynamic reports readable with browser scripting disabled.
  return <Suspense fallback={null}><html lang="en"><body>
    <header className="mast"><nav aria-label="Primary"><a className="brand" href="/"><span className="mark" aria-hidden="true">M</span>MotionSwift</a>
      <div className="navlinks"><a href="/benchmarks">Benchmarks</a><a href={'https://github.com/' + repository}>GitHub ↗</a></div>
    </nav></header>
    <main>{children}</main>
  </body></html></Suspense>;
}
