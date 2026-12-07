'use client';
import {useEffect,useRef} from 'react';
import {useLocale} from '@/components/locale';

const width = 174;
const height = 104;

function dot(context, [x,y], radius) {
  context.beginPath();
  context.arc(x,y,radius,0,2*Math.PI);
  context.fill();
}

export function CameraMinimap({camera,path,objects}) {
  const canvas = useRef(null);
  const {copy} = useLocale();
  useEffect(() => {
    const target = canvas.current;
    const ctx = target.getContext('2d');
    const [x,,z] = camera.position;
    const points = [...path,...objects,[x,z]];
    const xs = points.map(point => point[0]);
    const zs = points.map(point => point[1]);
    const minX = Math.min(...xs), maxX = Math.max(...xs);
    const minZ = Math.min(...zs), maxZ = Math.max(...zs);
    const unit = (height-24) / Math.max(maxX-minX,maxZ-minZ,1);
    const centerX = (minX+maxX)/2, centerZ = (minZ+maxZ)/2;
    const project = ([x,z]) => [width/2+(x-centerX)*unit,height/2+(z-centerZ)*unit];
    const accent = getComputedStyle(target).color;

    ctx.setTransform(2,0,0,2,0,0);
    ctx.clearRect(0,0,width,height);
    ctx.fillStyle = 'rgba(255,255,255,.33)';
    for (const object of objects) dot(ctx,project(object),1.15);

    ctx.beginPath();
    ctx.moveTo(...project(path[0]));
    for (const key of path.slice(1)) ctx.lineTo(...project(key));
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.4;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.fillStyle = accent;
    for (const key of path) {
      const [keyX,keyZ] = project(key);
      ctx.fillRect(keyX-2,keyZ-2,4,4);
    }

    const [cameraX,cameraZ] = project([x,z]);
    const dx = camera.target[0]-x, dz = camera.target[2]-z;
    const heading = Math.hypot(dx,dz) > 1e-6 ? Math.atan2(dz,dx) : -Math.PI/2;
    const halfFov = camera.fov*Math.PI/360;
    ctx.beginPath();
    ctx.moveTo(cameraX,cameraZ);
    for (const angle of [heading-halfFov,heading+halfFov]) {
      ctx.lineTo(cameraX+20*Math.cos(angle),cameraZ+20*Math.sin(angle));
    }
    ctx.closePath();
    ctx.globalAlpha = 0.25;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.stroke();
    ctx.fillStyle = '#fff';
    dot(ctx,[cameraX,cameraZ],3);
    target.dataset.frame = String(camera.frame);
  }, [camera,path,objects]);

  return <canvas ref={canvas} className="ms-camera-minimap" width={width*2} height={height*2}
    role="img" aria-label={copy.cameraMinimap}/>;
}
