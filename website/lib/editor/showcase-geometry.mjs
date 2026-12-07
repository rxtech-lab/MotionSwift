import {
  BoxGeometry, CircleGeometry, DodecahedronGeometry, IcosahedronGeometry, OctahedronGeometry,
  PlaneGeometry, TorusKnotGeometry,
} from 'three';

const geometries = {
  box:BoxGeometry, circle:CircleGeometry, dodecahedron:DodecahedronGeometry, icosahedron:IcosahedronGeometry,
  octahedron:OctahedronGeometry, plane:PlaneGeometry, torusKnot:TorusKnotGeometry,
};

export function makeGeometry({type,args}) {
  const Geometry = geometries[type];
  if (!Geometry) throw Error(`Unsupported showcase geometry ${type}`);
  return new Geometry(...args);
}
