// SkSVG understands presentation attributes, but doesn't cascade stylesheets.
// Resolve the static, local subset per SVG and per sample before serialization.
const camel = key => key.startsWith('--') ? key : key.replace(/-([a-z])/g, (_,c) => c.toUpperCase());
const unsupported = detail => { throw Error('ms/unsupported-css-value: SVG ' + detail); };

function selector(source) {
  const parts = source.trim().replace(/\s*>\s*/g, ' > ').split(/\s+/);
  const specificity = [0,0,0];
  const tests = parts.map((part,i) => {
    if (part === '>' && i && i < parts.length-1 && parts[i-1] !== '>') return null;
    if (!/^(?:\*|[a-zA-Z][\w-]*)?(?:[.#][\w-]+)*$/.test(part) || !part) unsupported('selector ' + source);
    const tokens = part.match(/[.#]?[\w-]+|\*/g);
    for (const token of tokens) {
      if (token !== '*') specificity[token[0] === '#' ? 0 : token[0] === '.' ? 1 : 2]++;
    }
    return node => tokens.every(token => {
      if (token[0] === '#') return node.props.id === token.slice(1);
      if (token[0] === '.') return String(node.props.className ?? node.props.class ?? '').split(/\s+/).includes(token.slice(1));
      return token === '*' || token === node.type;
    });
  });
  function matches(chain) {
    let n = chain.length - 1;
    for (let i = tests.length - 1; i >= 0; i--) {
      if (!tests[i]) continue;
      if (i < tests.length - 1 && tests[i+1]) {
        while (n >= 0 && !tests[i](chain[n])) n--;
      }
      if (n < 0 || !tests[i](chain[n])) return false;
      n--;
    }
    return true;
  }
  return {specificity, matches};
}

function stylesheets(root) {
  const rules = [];
  function visit(node) {
    if (node.type === 'style') {
      if (node.children.some(child => child.type !== '#text') ||
          Object.keys(node.props).some(k => !['children','type','id'].includes(k) && !k.startsWith('data-ms-'))) unsupported('style element');
      const css = node.children.map(child => child.text).join('').replace(/\/\*[\s\S]*?\*\//g,'');
      const rest = css.replace(/([^{}]+)\{([^{}]*)\}/g, (_,selectors,body) => {
        const normal = Object.create(null), important = Object.create(null);
        for (const decl of body.split(';')) {
          if (!decl.trim()) continue;
          const match = decl.trim().match(/^([\w-]+)\s*:\s*([\s\S]+?)\s*(!important)?$/i);
          if (!match) unsupported('declaration ' + decl);
          (match[3] ? important : normal)[camel(match[1])] = match[2];
        }
        for (const source of selectors.split(',')) rules.push({...selector(source), normal, important});
        return '';
      });
      if (rest.trim()) unsupported('stylesheet');
    } else node.children.forEach(visit);
  }
  visit(root);
  return rules.sort(({specificity:a},{specificity:b}) => a[0]-b[0] || a[1]-b[1] || a[2]-b[2]);
}

function resolve(value, vars, state) {
  if (typeof value !== 'string' || !value.includes('var(')) return value;
  // Bound both depth and total substitutions, including branching definitions.
  state ??= {active:new Set(), remaining:128};
  const result = value.replace(/var\(\s*(--[\w-]+)\s*(?:,([^()]*))?\)/g, (_,key,fallback) => {
    if (state.active.has(key)) unsupported('cyclic variable ' + key);
    if (--state.remaining < 0) unsupported('variable expansion limit');
    const raw = vars[key] ?? fallback?.trim();
    if (raw == null) unsupported('unresolved variable ' + key);
    state.active.add(key);
    const expanded = resolve(raw,vars,state);
    state.active.delete(key);
    return expanded;
  });
  if (result.includes('var(')) unsupported('variable expression');
  return result;
}

function cascade(node, chain, rules, inherited) {
  const style = Object.create(null);
  const matching = rules.length ? rules.filter(rule => rule.matches(chain)) : rules;
  for (const rule of matching) Object.assign(style,rule.normal);
  if (node.props.style != null && (typeof node.props.style !== 'object' || Array.isArray(node.props.style))) unsupported('style object');
  for (const [key,value] of Object.entries(node.props.style ?? {})) {
    if (value != null && value !== '') style[camel(key)] = value;
  }
  for (const rule of matching) Object.assign(style,rule.important);
  let vars = inherited;
  for (const key of Object.keys(style)) {
    if (!key.startsWith('--')) continue;
    if (vars === inherited) vars = Object.assign(Object.create(null),inherited);
    vars[key] = style[key];
    delete style[key];
  }
  for (const key of Object.keys(style)) style[key] = resolve(style[key],vars);
  return {style, vars};
}

function angle(value) {
  const n = parseFloat(value);
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?(?:deg|rad|grad|turn)?$/i.test(value)) unsupported('angle');
  if (value.endsWith('turn')) return n*360;
  if (value.endsWith('grad')) return n*.9;
  if (value.endsWith('rad')) return n*180/Math.PI;
  return Number(value.replace(/deg$/,''));
}

function transform(text,origin,box) {
  const result = String(text).replace(/([a-zA-Z]+)\(([^()]*)\)/g, (_,name,body) => {
    const args = body.trim().split(/[\s,]+/);
    if (/^(rotate|skewX|skewY)$/.test(name)) args[0] = angle(args[0]);
    if (/^translate[XY]?$/.test(name)) {
      for (let i=0;i<args.length;i++) args[i] = args[i].replace(/px$/,'');
    }
    if (/^(translate|scale)[XY]$/.test(name) && args.length === 1) {
      const neutral = name.startsWith('scale') ? 1 : 0;
      if (name.endsWith('Y')) args.unshift(neutral);
      else args.push(neutral);
      name = name.slice(0,-1);
    }
    return name+'('+args.join(' ')+')';
  });
  if (!origin) return result;
  const coords = String(origin).trim().split(/\s+/);
  if (/^(top|bottom)$/.test(coords[0])) coords.unshift(coords.splice(1,1)[0] || 'center');
  const axis = (coord,i) => {
    if (coord === 'center') coord = '50%';
    if (coord === (i ? 'top' : 'left')) coord = '0%';
    if (coord === (i ? 'bottom' : 'right')) coord = '100%';
    return coord.endsWith('%') ? box[i]+parseFloat(coord)*box[i+2]/100 : Number(coord.replace(/px$/,''));
  };
  const x=axis(coords[0],0), y=axis(coords[1] || 'center',1);
  return 'translate('+x+' '+y+') '+result+' translate('+(-x)+' '+(-y)+')';
}

// Convert CSS Color forms SkSVG doesn't parse (alpha hex, HSL, space/slash RGB).
function color(text) {
  if (/^#(?:[\da-f]{4}|[\da-f]{8})$/i.test(text)) {
    const hex = text.length === 5 ? text.slice(1).replace(/./g,'$&$&') : text.slice(1);
    const [r,g,b,a] = hex.match(/../g).map(v => parseInt(v,16));
    return 'rgba('+[r,g,b,a/255].join(',')+')';
  }
  if (text === 'transparent') return 'rgba(0,0,0,0)';
  if (text === 'rebeccapurple') return '#663399';
  const match = text.match(/^(rgb|hsl)a?\(([^()]*)\)$/i);
  if (!match) return null;
  const parts = match[2].trim().split(/\s*[,/]\s*|\s+/);
  if (parts.length < 3 || parts.length > 4 || parts.some(s => !s)) unsupported('color');
  const channel = (s,scale) => s.endsWith('%') ? Number(s.slice(0,-1))/100 : Number(s)/scale;
  const clamp = n => Math.max(0,Math.min(1,n));
  const a = channel(parts[3] ?? '1',1);
  let rgb;
  if (match[1].toLowerCase() === 'hsl') {
    const h = ((angle(parts[0])%360)+360)%360;
    const s = clamp(channel(parts[1],100)), l = clamp(channel(parts[2],100));
    rgb = [0,8,4].map(n => {
      const k = (n+h/30)%12;
      return l-s*Math.min(l,1-l)*Math.max(-1,Math.min(k-3,9-k,1));
    });
  } else rgb = parts.slice(0,3).map(s => channel(s,255));
  if (![...rgb,a].every(Number.isFinite)) unsupported('color');
  return 'rgba('+[...rgb.map(v => Math.round(clamp(v)*255)),clamp(a)].join(',')+')';
}

module.exports = {camel, stylesheets, cascade, resolve, transform, color};
