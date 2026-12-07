'use client';
import {useRef, useState} from 'react';
import {AnimatePresence, motion} from 'motion/react';
import {MoveHorizontal} from 'lucide-react';
import {Tabs, TabsList, TabsTrigger} from '@/components/ui/tabs';
import {Reveal, SectionHeading} from './reveal';
import {comparisons} from './data';

function WipeSlider({item}) {
  const box = useRef(null);
  const [split, setSplit] = useState(50);
  const move = clientX => {
    const r = box.current.getBoundingClientRect();
    setSplit(Math.min(100, Math.max(0, ((clientX - r.left) / r.width) * 100)));
  };
  const keys = {ArrowLeft: -2, ArrowRight: 2, Home: -100, End: 100};
  const aspect = item.id === 'ProductDemo' ? 'aspect-[16/10]' : 'aspect-video';
  return <div ref={box} className={'relative w-full touch-none overflow-hidden rounded-xl bg-black select-none ' + aspect}
    onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); move(e.clientX); }}
    onPointerMove={e => { if (e.currentTarget.hasPointerCapture(e.pointerId)) move(e.clientX); }}>
    <AnimatePresence mode="popLayout" initial={false}>
      <motion.div key={item.id} initial={{opacity: 0, scale: 1.02}} animate={{opacity: 1, scale: 1}} exit={{opacity: 0}} transition={{duration: 0.45}} className="absolute inset-0">
        <img src={`/media/OpenSource-${item.id}-motionswift.png`} alt={`${item.title} rendered by MotionSwift`} draggable="false" className="absolute inset-0 size-full object-cover"/>
        <img src={`/media/OpenSource-${item.id}-remotion.png`} alt={`${item.title} rendered by Remotion`} draggable="false"
          className="absolute inset-0 size-full object-cover" style={{clipPath: `inset(0 ${100 - split}% 0 0)`}}/>
      </motion.div>
    </AnimatePresence>
    <span className="absolute top-3 left-3 rounded-md bg-black/60 px-2 py-1 font-mono text-[11px] text-white backdrop-blur">Remotion · Chrome</span>
    <span className="absolute top-3 right-3 rounded-md bg-brand px-2 py-1 font-mono text-[11px] text-white">MotionSwift · Metal</span>
    <div className="absolute inset-y-0 w-px bg-white/80" style={{left: split + '%'}}>
      <button type="button" role="slider" aria-label="Comparison divider" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(split)}
        onKeyDown={e => { if (keys[e.key]) { e.preventDefault(); setSplit(s => Math.min(100, Math.max(0, s + keys[e.key]))); } }}
        className="absolute top-1/2 left-1/2 grid size-10 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize place-items-center rounded-full border border-white/40 bg-black/60 text-white backdrop-blur focus-visible:ring-4 focus-visible:ring-ring/60 focus-visible:outline-none">
        <MoveHorizontal className="size-4" aria-hidden="true"/>
      </button>
    </div>
  </div>;
}

export function Compare() {
  const [active, setActive] = useState(comparisons[0].id);
  const item = comparisons.find(c => c.id === active);
  return <section id="compare" className="scroll-mt-20 py-24">
    <div className="mx-auto max-w-6xl px-5">
      <SectionHeading eyebrow="Fidelity" title="Same TSX. Same pixels."/>
      <Reveal className="mt-12">
        <Tabs value={active} onValueChange={setActive} className="items-center">
          <TabsList className="h-auto max-w-full flex-wrap justify-center gap-1 rounded-xl p-1">
            {comparisons.map(c => <TabsTrigger key={c.id} value={c.id} className="rounded-lg px-3 py-1.5 font-mono text-xs">{c.id}</TabsTrigger>)}
          </TabsList>
        </Tabs>
        <div className="mx-auto mt-8 max-w-4xl rounded-2xl border bg-card p-2">
          <WipeSlider item={item}/>
          <div className="flex flex-wrap items-baseline justify-between gap-2 px-3 pt-3 pb-1">
            <p className="font-medium">{item.title} <span className="font-mono text-xs text-muted-foreground">· {item.source}</span></p>
            <p className="text-sm text-muted-foreground">{item.note}</p>
          </div>
        </div>
      </Reveal>
    </div>
  </section>;
}
