'use client';
import {useEffect,useRef,useState} from 'react';
import {Orbit,Video} from 'lucide-react';
import {Dialog} from './shell';
import {formatMessage} from '@/lib/i18n/messages.mjs';
import {useLocale} from '@/components/locale';

const axes = ['X','Y','Z'];

export function CameraControls({camera,orbit,ready,onEdit,onOrbit}) {
  const {copy,locale} = useLocale();
  const coordinates = new Intl.NumberFormat(locale,{maximumFractionDigits:2,minimumFractionDigits:2});
  return <div className="ms-camera-controls" role="group" aria-label={copy.camera}>
    <button type="button" onClick={onEdit} disabled={!ready} title={copy.editCamera} aria-label={copy.editCamera}>
      <Video size={14} aria-hidden="true"/><span>{copy.camera}</span>
    </button>
    <output aria-label={copy.cameraPosition} aria-live="off">
      {axes.map((axis,index) => <span key={axis}>{axis} {coordinates.format(camera.position[index])}</span>)}
    </output>
    <button type="button" onClick={onOrbit} disabled={!ready && !orbit} title={copy.orbitCamera}
      aria-label={copy.orbitCamera} aria-pressed={orbit}><Orbit size={16} aria-hidden="true"/></button>
  </div>;
}

function orbitPosition({position,target}, dx, dy) {
  const [x,y,z] = position.map((value,axis) => value - target[axis]);
  const radius = Math.hypot(x,y,z);
  const yaw = Math.atan2(x,z) - dx * Math.PI;
  const limit = Math.PI / 2 - 0.01;
  const pitch = Math.max(-limit, Math.min(limit, Math.atan2(y,Math.hypot(x,z)) + dy * Math.PI));
  const horizontal = radius * Math.cos(pitch);
  return [target[0] + horizontal * Math.sin(yaw), target[1] + radius * Math.sin(pitch), target[2] + horizontal * Math.cos(yaw)];
}

function dragPose(event, gesture) {
  const dx = event.clientX - gesture.x;
  const dy = event.clientY - gesture.y;
  if (Math.hypot(dx,dy) < 3) return null;
  return {...gesture.camera, position:orbitPosition(gesture.camera,dx/gesture.width,dy/gesture.height)};
}

export function CameraOrbitArea({camera,frame,cameraKeys,onStart,onDraft,onCommit}) {
  const drag = useRef(null);
  useEffect(() => () => onDraft(null), [onDraft]);

  function start(event) {
    if (!camera || drag.current || event.button !== 0 || !event.isPrimary) return;
    const {width,height} = event.currentTarget.getBoundingClientRect();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {id:event.pointerId,camera,cameraKeys,x:event.clientX,y:event.clientY,width,height};
    onStart(camera.frame);
  }

  function move(event) {
    const current = drag.current;
    if (!current || current.id !== event.pointerId) return;
    onDraft(current.camera.frame === frame && current.cameraKeys === cameraKeys ? dragPose(event,current) : null);
  }

  function finish(event, save) {
    const current = drag.current;
    if (!current || current.id !== event.pointerId) return;
    drag.current = null;
    onDraft(null);
    if (!save || current.camera.frame !== frame || current.cameraKeys !== cameraKeys) return;
    const pose = dragPose(event,current);
    if (pose && onCommit(pose) && event.pointerType === 'touch') navigator.vibrate?.(10);
  }

  return <div className="ms-camera-orbit-area" aria-hidden="true" onPointerDown={start} onPointerMove={move}
    onPointerUp={event => finish(event,true)} onPointerCancel={event => finish(event,false)}
    onLostPointerCapture={event => finish(event,false)}/>;
}

function CameraVector({label,name,values}) {
  return <fieldset className="ms-camera-vector">
    <legend>{label}</legend>
    <div>{axes.map((axis,index) => <label key={axis}>{axis}
      <input name={name+axis} type="number" step="any" defaultValue={Number(values[index].toFixed(4))} required/>
    </label>)}</div>
  </fieldset>;
}

export function CameraDialog({session,scene,layer,camera,timelineFrame,close,notify}) {
  const {copy} = useLocale();
  const [reset,setReset] = useState(false);
  const [error,setError] = useState('');
  const edited = layer.cameraKeys?.some(key => key.frame === camera.frame);

  function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    if (!reset && [...form.querySelectorAll('input')].every(input => Number(input.value) === Number(input.defaultValue))) {
      close();
      return;
    }
    const values = new FormData(form);
    const vector = name => axes.map(axis => Number(values.get(name+axis)));
    const pose = reset ? null : {position:vector('position'),target:vector('target'),
      fov:Number(values.get('fov')),roll:Number(values.get('roll')) * Math.PI / 180};
    try {
      if (session.changeCameraKey(scene.id,layer.id,camera.frame,pose)) notify(reset ? copy.cameraKeyReset : copy.cameraKeyApplied);
      if (matchMedia('(pointer: coarse)').matches) navigator.vibrate?.(10);
      close();
    } catch (failure) { setError(failure.message); }
  }

  return <Dialog title={reset ? copy.resetCameraKey : copy.editCamera} onClose={close}>
    <form onSubmit={submit}>
      {reset ? <p>{copy.cameraKeyResetConfirm}</p> : <>
        <p className="ms-camera-frame">{formatMessage(copy.frameNumber,{number:timelineFrame})}</p>
        <CameraVector label={copy.cameraPosition} name="position" values={camera.position}/>
        <CameraVector label={copy.cameraTarget} name="target" values={camera.target}/>
        <div className="ms-camera-lens">
          <label>{copy.cameraFov}<input name="fov" type="number" step="any" min="0.1" max="179.9" required defaultValue={camera.fov}/></label>
          <label>{copy.cameraRoll}<input name="roll" type="number" step="any" required defaultValue={Number((camera.roll * 180 / Math.PI).toFixed(4))}/></label>
        </div>
      </>}
      {error && <p role="alert" className="ms-export-error">{error}</p>}
      <div className="ms-dialog-actions">
        {reset ? <button type="button" onClick={() => {setError('');setReset(false);}}>{copy.cancel}</button>
          : edited && <button type="button" onClick={() => {setError('');setReset(true);}}>{copy.resetCameraKey}</button>}
        <button className={reset ? 'ms-danger' : 'ms-primary'}>{reset ? copy.resetCameraKey : copy.apply}</button>
      </div>
    </form>
  </Dialog>;
}
