'use client';
import {Check, ChevronRight, LoaderCircle, Wrench} from 'lucide-react';
import AssistantMarkdown from './markdown';

const titles = {
  create_scene:'Create scene', set_scene:'Update scene', create_text:'Create text layer',
  set_text:'Edit text', set_position:'Move layer', set_timing:'Change timing',
  set_entrance:'Animate entrance', rename_layer:'Rename layer', reorder_layer:'Reorder layer', remove_layer:'Remove layer',
};

function describe(op) {
  switch (op.op) {
  case 'create_text': return '“' + op.text + '” · frame ' + op.from + ' · ' + op.duration + ' frames';
  case 'set_text': return '“' + op.text + '”';
  case 'set_timing': return 'From frame ' + op.from + ' for ' + op.duration + ' frames';
  case 'set_position': return [op.x !== undefined && 'X ' + op.x, op.y !== undefined && 'Y ' + op.y].filter(Boolean).join(' · ');
  case 'create_scene':
  case 'set_scene': return [op.name, op.duration && op.duration + ' frames', op.background].filter(Boolean).join(' · ');
  case 'set_entrance': return op.entrance;
  case 'rename_layer': return '“' + op.name + '”';
  case 'reorder_layer': return op.layerId + ' ' + op.placement + ' ' + op.targetLayerId;
  case 'remove_layer': return op.layerId;
  default: return 'Reviewing scene change';
  }
}

export function ChangeRows({operations, pending=false}) {
  if (!operations.length) return null;
  return <section className="ms-change-list" aria-label={pending ? 'Pending scene operations' : 'Completed scene operations'}>
    <p className="ms-change-label">{pending ? 'Proposed scene change' : 'Applied scene change'}</p>
    {operations.map((op,index) => <details className="ms-tool-row" key={index}>
      <summary><ChevronRight className="ms-disclosure" aria-hidden="true"/><Wrench className="ms-tool-icon" aria-hidden="true"/>
        <span>{titles[op.op] || 'Scene change'}</span>
        {pending ? <LoaderCircle className="ms-tool-progress" aria-label="Pending"/> : <Check className="ms-tool-check" aria-label="Completed"/>}
      </summary>
      <p>{describe(op)}</p>
    </details>)}
  </section>;
}

export function Turn({turn}) {
  const user=turn.messages.find(m=>m.role==='user');
  const parts=turn.messages.find(m=>m.role==='assistant')?.content || [];
  return <article className="ms-turn">
    <p className="ms-user-prompt" aria-label="You">{user?.content}</p>
    {parts.map((part,index) => {
      if(part.type==='text') return <AssistantMarkdown key={index} text={part.text}/>;
      if(part.type!=='tool-call' || (turn.appliedIds && !turn.appliedIds.includes(part.toolCallId))) return null;
      return <ChangeRows key={index} operations={part.input?.operations || []}/>;
    })}
  </article>;
}
