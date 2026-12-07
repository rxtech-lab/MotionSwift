'use client';
import {Check, ChevronRight, LoaderCircle, Wrench} from 'lucide-react';
import AssistantMarkdown from './markdown';
import {formatMessage} from '@/lib/i18n/messages.mjs';
import {useLocale} from '@/components/locale';

function describe(op, studio) {
  const frames = count => formatMessage(count===1 ? studio.framesOne : studio.framesMany,{count});
  switch (op.op) {
  case 'create_text': return '“' + op.text + '” · ' + formatMessage(studio.frameNumber,{number:op.from}) + ' · ' + frames(op.duration);
  case 'set_text': return '“' + op.text + '”';
  case 'set_timing': return formatMessage(studio.flowcy.fromFor,op);
  case 'set_position': return [op.x !== undefined && 'X ' + op.x, op.y !== undefined && 'Y ' + op.y].filter(Boolean).join(' · ');
  case 'create_scene':
  case 'set_scene': return [op.name, op.duration && frames(op.duration), op.background].filter(Boolean).join(' · ');
  case 'set_entrance': return studio[op.entrance] ?? op.entrance;
  case 'rename_layer': return '“' + op.name + '”';
  case 'reorder_layer': return op.layerId + ' ' + op.placement + ' ' + op.targetLayerId;
  case 'remove_layer': return op.layerId;
  default: return studio.flowcy.reviewing;
  }
}

export function ChangeRows({operations, pending=false}) {
  const {copy:studio} = useLocale();
  const copy = studio.flowcy;
  if (!operations.length) return null;
  return <section className="ms-change-list" aria-label={pending ? copy.pendingOperations : copy.completedOperations}>
    <p className="ms-change-label">{pending ? copy.proposed : copy.applied}</p>
    {operations.map((op,index) => <details className="ms-tool-row" key={index}>
      <summary><ChevronRight className="ms-disclosure" aria-hidden="true"/><Wrench className="ms-tool-icon" aria-hidden="true"/>
        <span>{copy[op.op] || copy.sceneChange}</span>
        {pending ? <LoaderCircle className="ms-tool-progress" aria-label={copy.pending}/> : <Check className="ms-tool-check" aria-label={copy.completed}/>}
      </summary>
      <p>{describe(op,studio)}</p>
    </details>)}
  </section>;
}

export function Turn({turn}) {
  const {copy:{flowcy}} = useLocale();
  const user=turn.messages.find(m=>m.role==='user');
  const parts=turn.messages.find(m=>m.role==='assistant')?.content || [];
  return <article className="ms-turn">
    <p className="ms-user-prompt" aria-label={flowcy.you}>{user?.content}</p>
    {parts.map((part,index) => {
      if(part.type==='text') return <AssistantMarkdown key={index} text={part.text}/>;
      if(part.type!=='tool-call' || (turn.appliedIds && !turn.appliedIds.includes(part.toolCallId))) return null;
      return <ChangeRows key={index} operations={part.input?.operations || []}/>;
    })}
  </article>;
}
