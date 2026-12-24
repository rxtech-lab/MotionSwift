// Host SVG is a vector island. React evaluates its subtree on every sampled frame;
// only the island root participates in Yoga/editor layout. Skia owns SVG geometry.
const elements = require('./svg-elements');
const css = require('./svg-css');
const {calibrate} = require('./svg-geometry');
const names = list => new Set(list.trim().split(/\s+/));
// Only presentation names use kebab case in XML. Geometry and filter parameters
// such as pathLength, viewBox and stdDeviation are case sensitive.
const presentation = names(`
  alignmentBaseline baselineShift clip clipPath clipRule color colorInterpolation
  colorInterpolationFilters colorProfile colorRendering cursor direction display dominantBaseline
  enableBackground fill fillOpacity fillRule filter floodColor floodOpacity fontFamily fontSize
  fontSizeAdjust fontStretch fontStyle fontVariant fontWeight glyphOrientationHorizontal
  glyphOrientationVertical imageRendering isolation kerning letterSpacing lightingColor marker
  markerEnd markerMid markerStart mask maskType mixBlendMode opacity overflow paintOrder
  pointerEvents shapeRendering stopColor stopOpacity stroke strokeDasharray strokeDashoffset
  strokeLinecap strokeLinejoin strokeMiterlimit strokeOpacity strokeWidth textAnchor textDecoration
  textRendering transform transformBox transformOrigin unicodeBidi vectorEffect visibility
  whiteSpace wordSpacing writingMode
`);
const attributes = names(`
  id className lang role focusable tabIndex version baseProfile xmlns xmlnsXlink xmlLang xmlSpace
  viewBox preserveAspectRatio x y width height x1 x2 y1 y2 cx cy r rx ry d points pathLength
  fx fy fr offset gradientUnits gradientTransform spreadMethod clipPathUnits maskUnits maskContentUnits
  patternUnits patternContentUnits patternTransform href dx dy rotate textLength lengthAdjust
  startOffset method spacing side path filterUnits filterRes primitiveUnits in in2 result type mode
  values operator k1 k2 k3 k4 stdDeviation edgeMode baseFrequency numOctaves seed stitchTiles
  scale xChannelSelector yChannelSelector radius slope intercept amplitude exponent tableValues
  azimuth elevation z pointsAtX pointsAtY pointsAtZ limitingConeAngle surfaceScale diffuseConstant
  specularConstant specularExponent kernelUnitLength requiredExtensions requiredFeatures systemLanguage
`);
const aliases = new Map(Object.entries({
  className:'class',tabIndex:'tabindex',href:'xlink:href',xmlLang:'xml:lang',xmlSpace:'xml:space',
}));
const colors = names('color fill stroke stopColor floodColor lightingColor');
const localURL = /^url\(\s*(['"]?)(#[\w.:-]+)\1\s*\)$/i;
const externalURL = text => /url\s*\(/i.test(text) && !localURL.test(text);
const lengthToken = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?(?:px|%)?$/i;
const escape = value => String(value).replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const enums = {
  fillRule:['nonzero','evenodd'],clipRule:['nonzero','evenodd'],strokeLinecap:['butt','round','square'],
  strokeLinejoin:['miter','round','bevel'],gradientUnits:['userSpaceOnUse','objectBoundingBox'],
  clipPathUnits:['userSpaceOnUse','objectBoundingBox'],maskUnits:['userSpaceOnUse','objectBoundingBox'],
  maskContentUnits:['userSpaceOnUse','objectBoundingBox'],spreadMethod:['pad','reflect','repeat'],
};
const numeric = new Set(['width','height','x','y','x1','x2','y1','y2','cx','cy','r','rx','ry','fx','fy','fr',
  'strokeWidth','strokeDashoffset','strokeMiterlimit','offset']);
const namedColors = new Set("transparent aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen".split(" "));
const alpha = new Set(['opacity','fillOpacity','strokeOpacity','stopOpacity','floodOpacity']);
const finite = value => Number.isFinite(value) && Math.abs(value) <= 3.402823e38;
function pathData(text) {
  if (!/^[mM]/.test(text)) throw Error('ms/unsupported-svg-value: path data');
  const arity={m:2,l:2,h:1,v:1,c:6,s:4,q:4,t:2,a:7,z:0};
  // Arc flags may abut each other and the x coordinate. Split those tokens
  // before measuring so the length library and SkSVG see identical arguments.
  const number = /[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/iy;
  const separator = /[\s,]*/y;
  let normalized='', last=0;
  for (let i=0;i<text.length;) {
    const command=text[i++].toLowerCase(), count=arity[command];
    if (count===undefined) throw Error('ms/unsupported-svg-value: path command');
    let args=0;
    for (;;) {
      separator.lastIndex=i;
      separator.exec(text);
      i=separator.lastIndex;
      if (i===text.length || /[a-z]/i.test(text[i])) break;
      const index=args%count;
      if (command==='a' && (index===3 || index===4)) {
        if (text[i]!=='0' && text[i]!=='1') throw Error('ms/unsupported-svg-value: arc arguments');
        i++;
        if (/\d/.test(text[i])) {
          normalized+=text.slice(last,i)+' ';
          last=i;
        }
      } else {
        number.lastIndex=i;
        const token=number.exec(text);
        if (!token || !finite(Number(token[0])) || (command==='a' && index<2 && Number(token[0])<0))
          throw Error('ms/unsupported-svg-value: path arguments');
        i=number.lastIndex;
      }
      args++;
    }
    if (count===0 ? args!==0 : !args || args%count!==0) throw Error('ms/unsupported-svg-value: path arguments');
  }
  return normalized+text.slice(last);
}
function svgTransform(text) {
  let consumed='';
  for(const match of text.matchAll(/([a-zA-Z]+)\(([^()]*)\)/g)) {
    consumed+=match[0];
    const values=match[2].trim().split(/[ ,]+/).map(Number);
    const counts={matrix:[6],translate:[1,2],scale:[1,2],rotate:[1,3],skewX:[1],skewY:[1]};
    if(!Object.hasOwn(counts,match[1]) || !counts[match[1]].includes(values.length) || values.some(n=>!finite(n))) throw Error('ms/unsupported-svg-value: SVG transform');
  }
  if(!consumed || consumed.replace(/\s/g,'')!==text.replace(/\s/g,'')) throw Error('ms/unsupported-svg-value: SVG transform');
}
function validate(key,value,type) {
  const text=String(value).trim();
  if (externalURL(text)) throw Error('ms/unsupported-svg-value: external SVG resource');
  if (key==='href' && !/^#[\w.:-]+$/.test(text)) throw Error('ms/unsupported-svg-value: local fragment required');
  if (key==='d' && text) return pathData(text);
  if (['transform','gradientTransform','patternTransform'].includes(key)) svgTransform(text);
  if (Object.hasOwn(enums,key) && !enums[key].includes(text)) throw Error('ms/unsupported-svg-value: '+key);
  if (key==='pathLength' && (!lengthToken.test(text) || !finite(Number(text)) || Number(text)<0))
    throw Error('ms/unsupported-svg-value: pathLength');
  if (numeric.has(key) || ['points','strokeDasharray'].includes(key)) {
    if (key==='strokeDasharray' && text==='none') return text;
    const list = ['points','strokeDasharray'].includes(key) || (['text','tspan'].includes(type) && ['x','y'].includes(key));
    const parts = list ? text.split(/[\s,]+/) : [text];
    const positive = ['width','height','r','rx','ry','fr','strokeWidth','strokeMiterlimit','strokeDasharray'].includes(key);
    if ((key==='points' && parts.length%2) || parts.some(v=>!lengthToken.test(v) ||
        !finite(key==='points' ? Number(v) : parseFloat(v)) || (positive && parseFloat(v)<0)))
      throw Error('ms/unsupported-svg-value: '+key);
  }
  if (alpha.has(key)) {
    const n = text.endsWith('%') ? Number(text.slice(0,-1))/100 : Number(text);
    if (!finite(n) || n<0 || n>1) throw Error('ms/unsupported-svg-value: '+key+' requires 0...1');
    return n;
  }
  if (colors.has(key)) {
    const converted = css.color(text);
    if (converted) return converted;
    if (!/^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(text) && !namedColors.has(text.toLowerCase()) &&
        text!=='none' && text!=='currentColor' && !localURL.test(text))
      throw Error('ms/unsupported-svg-value: '+key+' color');
  }
  if (['clipPath','mask','filter','marker','markerStart','markerMid','markerEnd'].includes(key) &&
      text!=='none' && !localURL.test(text)) throw Error('ms/unsupported-svg-value: '+key+' requires a local fragment');
  if (key==='viewBox') {
    const parts=text.split(/[\s,]+/).map(Number);
    if(parts.length!==4 || parts.some(n=>!finite(n)) || parts[2]<=0 || parts[3]<=0)
      throw Error('ms/unsupported-svg-value: viewBox');
  }
  if (key==='preserveAspectRatio' && !/^(none|x(Min|Mid|Max)Y(Min|Mid|Max)( (meet|slice))?)$/.test(text))
    throw Error('ms/unsupported-svg-value: preserveAspectRatio');
  return text.replace(localURL,'url($2)');
}

function propKey(key) {
  if (key === 'class') return 'className';
  if (key === 'xlinkHref' || key === 'xlink:href') return 'href';
  if (key === 'xmlns:xlink') return 'xmlnsXlink';
  if (/^(data|aria)-[\w.-]+$/.test(key)) return key;
  return css.camel(key);
}

function xmlName(key) {
  if (presentation.has(key)) return key.replace(/[A-Z]/g, c => '-' + c.toLowerCase());
  return aliases.get(key) ?? key;
}

// Keep layout, compositing and CSS transforms on the outer box. SVG paint,
// fonts and local fragment effects must reach SkSVG, including on the root.
function boxProperty(key,value) {
  if (['clipPath','filter'].includes(key)) return !localURL.test(value);
  return ['overflow','transform','transformOrigin','mixBlendMode','opacity','display'].includes(key) ||
    (!presentation.has(key) && (!attributes.has(key) || key==='width' || key==='height'));
}

function host(node) {
  const rules = css.stylesheets(node);
  const layout = Object.create(null);
  const chain = [];
  function render(current,parent) {
    const {type,children} = current;
    if (type === 'style') return '';
    if (type === '#text') {
      if (['text','textPath','tspan','title','desc'].includes(chain.at(-1).type)) return escape(current.text);
      if (!current.text.trim()) return '';
    }
    if (!elements.has(type)) throw Error('ms/unsupported-element: inline SVG ' + type);
    chain.push(current);
    const root = current === node;
    const {style,vars} = css.cascade(current,chain,rules,parent.vars);
    const props = Object.create(null);
    for (const [key,raw] of Object.entries(current.props)) {
      if (['children','style','key','ref'].includes(key) || key.startsWith('data-ms-') || raw == null) continue;
      props[propKey(key)] = css.resolve(raw,vars);
    }
    for (const [key,value] of Object.entries(style)) {
      if (root && boxProperty(key,value)) {
        if (externalURL(value)) throw Error('ms/unsupported-svg-value: external SVG resource');
        layout[key] = key==='display' && ['block','inline','inline-block'].includes(value) ? 'flex' : value;
        if (key==='opacity') layout[key] = validate(key,value,type);
        if (['opacity','transform','clipPath','filter','display'].includes(key)) delete props[key];
      } else props[key] = value;
    }
    if (root) {
      for (const key of ['width','height']) {
        const raw = layout[key] ?? props[key] ?? (key==='width' ? 300 : 150);
        layout[key] = typeof raw === 'string' && lengthToken.test(raw) && finite(Number(raw)) ? Number(raw) : raw;
        if (style[key] != null) delete props[key];
      }
    }
    let box = parent.box;
    if (type === 'svg') {
      box = props.viewBox != null ? String(props.viewBox).trim().split(/[\s,]+/).map(Number)
        : [0,0,...['width','height'].map((k,i) => {
            const value = (root ? layout[k] : props[k]) ?? '100%';
            return String(value).endsWith('%') ? parent.box[i+2]*parseFloat(value)/100 : parseFloat(value);
          })];
    }
    if (props.transform === 'none' || props.transform === 'inherit') delete props.transform;
    if (props.transform != null) {
      props.transform = css.transform(props.transform,props.transformOrigin,box);
      // The origin has been baked into the transform for SkSVG.
      delete props.transformOrigin;
    }
    for (const [key,value] of Object.entries(props)) {
      if (!attributes.has(key) && !presentation.has(key) && !/^(aria|data)-[\w.-]+$/.test(key))
        throw Error('ms/unsupported-svg-attribute: ' + key);
      if (key==='xmlns' || key==='xmlnsXlink') {
        const ns = key==='xmlns' ? 'http://www.w3.org/2000/svg' : 'http://www.w3.org/1999/xlink';
        if (value!==ns) throw Error('ms/unsupported-svg-value: '+key);
        delete props[key];
        continue;
      }
      if (!['string','number','boolean'].includes(typeof value) || (typeof value==='number' && !finite(value)))
        throw Error('ms/unsupported-svg-value: '+key);
      if (value==='inherit' && presentation.has(key)) delete props[key];
      else props[key] = validate(key,value,type);
    }
    // The editor hit-tests the outer box and only supports auto and none.
    if (root && ['auto','none'].includes(props.pointerEvents)) layout.pointerEvents = props.pointerEvents;
    const dash = {
      array: props.strokeDasharray ?? parent.dash.array,
      offset: props.strokeDashoffset ?? parent.dash.offset,
    };
    calibrate(type,props,dash,box);
    let xml = '<'+type;
    if (root) xml += ' xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"';
    for (const [key,value] of Object.entries(props)) xml += ' '+xmlName(key)+'="'+escape(value)+'"';
    xml += '>';
    const context = {vars,dash,box};
    for (const child of children) xml += render(child,context);
    chain.pop();
    return xml + '</'+type+'>';
  }
  const src = render(node,{vars:Object.create(null),dash:{},box:[0,0,300,150]});
  return {src,style:{...layout}};
}
module.exports = {host, serialize: node => host(node).src};
