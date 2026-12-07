// The browser lays out the supported host tree at composition resolution. WASM paints the
// resulting rectangles and composites text. Shadow DOM keeps application styles out of the frame.
const tags = new Set('div span p h1 h2 h3 h4 h5 h6 br section header footer main strong b em i'.split(' '));
const styles = new Set(('position left right top bottom width height minWidth minHeight maxWidth maxHeight ' +
  'display flex flexDirection flexGrow flexShrink flexBasis flexWrap alignItems alignSelf alignContent justifyContent ' +
  'gap rowGap columnGap margin marginLeft marginRight marginTop marginBottom padding paddingLeft paddingRight ' +
  'paddingTop paddingBottom boxSizing backgroundColor color borderRadius fontFamily fontSize fontStyle fontWeight ' +
  'lineHeight textAlign whiteSpace').split(' '));
const unitless = new Set(['flex', 'flexGrow', 'flexShrink', 'lineHeight', 'fontWeight']);

function fillColor(value) {
  if (value === 'rgba(0, 0, 0, 0)' || value === 'transparent') return null;
  const match = /^rgb\((\d+), (\d+), (\d+)\)$/.exec(value);
  if (!match) throw Error('The WASM renderer requires an opaque sRGB fill: ' + value);
  return '#' + match.slice(1).map(channel => Number(channel).toString(16).padStart(2, '0')).join('');
}

export function createFileLayout({width, height}) {
  const host = document.createElement('div');
  host.style.cssText = 'all:initial;position:fixed;left:0;top:0;opacity:0;pointer-events:none;contain:strict;';
  host.style.width = width + 'px';
  host.style.height = height + 'px';
  host.inert = true;
  host.setAttribute('aria-hidden', 'true');
  const stage = document.createElement('div');
  stage.style.cssText = 'all:initial;display:block;position:relative;width:100%;height:100%;font:16px sans-serif;';
  host.attachShadow({mode:'closed'}).append(stage);
  document.body.append(host);

  function layout(nodes) {
    const items = [];
    function mount(node, parent, parentSource) {
      const source = node.source || parentSource;
      if (node.type === '#text') {
        const element = document.createTextNode(node.text);
        parent.append(element);
        items.push({node, element, source});
        return;
      }
      if (!tags.has(node.type)) throw Error('Unsupported WASM element ' + node.type + ' at ' + (source || node.path));
      const element = document.createElement(node.type);
      for (const [key, value] of Object.entries(node.style)) {
        if (value == null) continue;
        if (!styles.has(key)) throw Error('Unsupported WASM style ' + key + ' at ' + (source || node.path));
        element.style[key] = typeof value === 'number' && !unitless.has(key) ? value + 'px' : value;
      }
      parent.append(element);
      if (element.style.display === 'none') return;
      items.push({node, element, source});
      node.children.forEach(child => mount(child, element, source));
    }

    stage.replaceChildren();
    nodes.forEach(node => mount(node, stage, null));
    const origin = stage.getBoundingClientRect();
    const layers = [];
    for (const {node, element, source} of items) {
      const text = node.type === '#text';
      const css = getComputedStyle(text ? element.parentElement : element);
      const color = fillColor(text ? css.color : css.backgroundColor);
      if (!color) continue;
      let rect;
      if (text) {
        const range = document.createRange();
        range.selectNodeContents(element);
        if (range.getClientRects().length > 1) throw Error('Wrapped text is unsupported at ' + (source || node.path));
        rect = range.getBoundingClientRect();
      } else {
        rect = element.getBoundingClientRect();
      }
      if (!rect.width || !rect.height) continue;
      const layer = {id: (source || '') + '#' + node.path, name:text ? node.text : node.type,
        source, x:rect.x-origin.x, y:rect.y-origin.y, width:rect.width, height:rect.height, color};
      if (text) layers.push({...layer, kind:'text', text:node.text, font:[css.fontStyle, css.fontWeight, css.fontSize, css.fontFamily].join(' ')});
      else {
        const radius = css.borderRadius;
        if (!/^\d+(\.\d+)?(px|%)$/.test(radius)) throw Error('Unsupported border radius ' + radius);
        const scale = radius.endsWith('%') ? Math.min(rect.width, rect.height) / 100 : 1;
        layers.push({...layer, kind:'shape', radius:parseFloat(radius) * scale});
      }
    }
    return layers;
  }
  return {layout, release:() => host.remove()};
}
