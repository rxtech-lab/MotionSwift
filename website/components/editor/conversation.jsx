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

export function ToolRows({calls, pending=false, animate=false}) {
  const {copy:studio} = useLocale();
  const copy = studio.flowcy;
  if (!calls.length) return null;
  const rows=calls.map((call,index)=>{
    const {files,operations}=call.input ?? call.arguments ?? {};
    const inspecting=(call.toolName ?? call.name)==='review_frame';
    const title=inspecting ? formatMessage(copy.inspectFrame,{frame:(call.input ?? call.arguments).frame})
      : Array.isArray(files)?copy.editSources:copy.sceneChange;
    return <details className="ms-tool-row" key={call.toolCallId ?? call.id} data-enter={animate}
      style={{'--tool-order':Math.min(index,5)}}>
      <summary><ChevronRight className="ms-disclosure" aria-hidden="true"/><Wrench className="ms-tool-icon" aria-hidden="true"/>
        <span>{title}</span>
        {pending ? <LoaderCircle className="ms-tool-progress" aria-label={copy.pending}/> : <Check className="ms-tool-check" aria-label={copy.completed}/>}
      </summary>
      <ul>
        {Array.isArray(files) && files.filter(file=>typeof file?.path==='string').map(({path,source},i)=><li key={i}>
          <code>{path}</code>{source===null && <span> · {copy.removedFile}</span>}</li>)}
        {Array.isArray(operations) && operations.filter(op=>typeof op?.op==='string').map((op,i)=><li key={i}>
          <span>{copy[op.op] || copy.sceneChange}</span> · {describe(op,studio)}</li>)}
      </ul>
    </details>;
  });
  return <section className="ms-change-list" aria-label={pending ? copy.pendingOperations : copy.completedOperations}>
    <p className="ms-change-label">{pending ? copy.compilingChanges : copy.compiledChanges}</p>
    {calls.length===1 ? rows : <details className="ms-tool-group" open={pending || undefined} data-enter={animate}>
      <summary><ChevronRight className="ms-disclosure" aria-hidden="true"/>{formatMessage(copy.toolCalls,{count:calls.length})}</summary>
      <div>{rows}</div>
    </details>}
  </section>;
}

export function ChatTurn({prompt,children}) {
  const {copy:{flowcy}} = useLocale();
  return <article className="ms-turn">
    {prompt && <p className="ms-user-prompt" aria-label={flowcy.you}>{prompt}</p>}
    {children}
  </article>;
}

export function StreamingReply({text}) {
  const {copy:{flowcy}} = useLocale();
  return text ? <AssistantMarkdown text={text}/> : <p className="ms-answer ms-thinking">{flowcy.thinking}</p>;
}

export function Turn({turn,animate}) {
  const {locale,copy:{flowcy}} = useLocale();
  const user=turn.messages.find(m=>m.role==='user');
  const parts=turn.messages.filter(message=>message.role==='assistant').flatMap(({content})=>
    typeof content==='string' ? [{type:'text',text:content}] : content);
  const calls=parts.filter(part=>part.type==='tool-call' && (!turn.appliedIds || turn.appliedIds.includes(part.toolCallId)));
  const replies=parts.filter(part=>part.type==='text' && part.text.trim());
  const results=turn.messages.filter(m=>m.role==='tool').flatMap(m=>m.content);
  const inspections=parts.filter(part=>part.type==='tool-call' && part.toolName==='review_frame');
  const usage=turn.usage;
  return <ChatTurn prompt={user?.content}>
    {inspections.map((part,i)=>{
      const value=results.find(result=>result.toolCallId===part.toolCallId)?.output?.value;
      return <p key={i} className="ms-answer">{value?.error || formatMessage(flowcy.inspectedFrame,{frame:part.input.frame})}</p>;
    })}
    <ToolRows calls={calls} animate={animate}/>
    {replies.map((part,index) => <AssistantMarkdown key={index} text={part.text}/>)}
    {!!calls.length && !replies.length && <p className="ms-answer">{flowcy.sceneApplied}</p>}
    {usage && <p className="ms-turn-usage">{formatMessage(usage.scope==='edit'?flowcy.editUsage:flowcy.turnUsage,{
      total:usage.totalTokens.toLocaleString(locale),
      input:usage.inputTokens.toLocaleString(locale),
      output:usage.outputTokens.toLocaleString(locale),
    })}</p>}
  </ChatTurn>;
}
