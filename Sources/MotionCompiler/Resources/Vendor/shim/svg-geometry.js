// SkSVG applies dash lengths directly in user units, without pathLength calibration.
// Measure only when a sampled shape has both pathLength and a dashed stroke.
function perimeter(rx,ry) {
  if (rx === ry) return 2*Math.PI*rx;
  // Ramanujan's second ellipse perimeter approximation.
  const h = ((rx-ry)/(rx+ry))**2;
  return Math.PI*(rx+ry)*(1+3*h/(10+Math.sqrt(4-3*h)));
}

function length(type,p,box) {
  const n = (key,axis) => {
    const v = p[key] ?? 0;
    if (!String(v).endsWith('%')) return parseFloat(v);
    const extent = axis == null ? Math.hypot(box[2],box[3])/Math.SQRT2 : box[axis+2];
    return parseFloat(v)*extent/100;
  };
  switch (type) {
    case 'path': return p.d ? require('@remotion/paths').getLength(p.d) : 0;
    case 'circle': return 2*Math.PI*n('r');
    case 'ellipse': return perimeter(n('rx',0),n('ry',1));
    case 'line': return Math.hypot(n('x2',0)-n('x1',0),n('y2',1)-n('y1',1));
    case 'rect': {
      const w=n('width',0), h=n('height',1);
      const rx=Math.min(w/2,p.rx == null ? n('ry',1) : n('rx',0));
      const ry=Math.min(h/2,p.ry == null ? n('rx',0) : n('ry',1));
      return 2*(w+h) + (rx && ry ? perimeter(rx,ry)-4*(rx+ry) : 0);
    }
    case 'polygon':
    case 'polyline': {
      const xy = String(p.points ?? '').trim().split(/[\s,]+/).map(Number);
      if (type === 'polygon') xy.push(xy[0],xy[1]);
      let total=0;
      for (let i=2;i<xy.length;i+=2) total+=Math.hypot(xy[i]-xy[i-2],xy[i+1]-xy[i-1]);
      return total;
    }
    default: return 0;
  }
}

function calibrate(type,props,dash,box) {
  if (props.pathLength == null || !dash.array || dash.array === 'none') return;
  // A zero author length makes non-zero distances effectively infinite.
  const scale = length(type,props,box) / (Number(props.pathLength) || 1e-6);
  if (!scale) return;
  const convert = value => {
    if (value.endsWith('%')) return value;
    const n = parseFloat(value)*scale;
    if (!Number.isFinite(n) || Math.abs(n)>3.402823e38) throw Error('ms/unsupported-svg-value: scaled dash length');
    return String(n);
  };
  // The same XML can be shown as a browser image. Avoid calibrating it twice.
  delete props.pathLength;
  props.strokeDasharray = String(dash.array).split(/[\s,]+/).map(convert).join(' ');
  if (dash.offset != null) props.strokeDashoffset = convert(String(dash.offset));
}
module.exports = {calibrate};
