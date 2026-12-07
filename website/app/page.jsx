export default function Landing() {
  return <section className="landing">
    <div className="intro"><div><p className="eyebrow"><span className="signal"/> Renderer benchmarks</p><h1>MotionSwift</h1></div>
      <a className="button prominent" href="/benchmarks">View benchmarks <span aria-hidden="true">→</span></a></div>
    <figure className="screen"><video aria-label="MotionSwift README animation" controls playsInline muted loop preload="auto" src="/motionswift.mp4"/>
      <figcaption><span>MotionSwift README animation</span><span>960 × 540 <b>·</b> 30 fps <b>·</b> 5 seconds</span></figcaption></figure>
  </section>;
}
