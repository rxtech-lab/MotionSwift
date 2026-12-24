// Keep source inspection and the reconciled SVG tree on the same element set.
// <style> is consumed by the host. SkSVG handles the other drawing elements.
module.exports = new Set(`
  svg g defs path rect circle ellipse line polyline polygon linearGradient radialGradient
  stop clipPath mask use pattern text tspan textPath title desc style filter
  feBlend feColorMatrix feComponentTransfer feComposite feDiffuseLighting feDisplacementMap
  feDistantLight feFlood feFuncA feFuncB feFuncG feFuncR feGaussianBlur feMerge feMergeNode
  feMorphology feOffset fePointLight feSpecularLighting feSpotLight feTurbulence
`.trim().split(/\s+/));
