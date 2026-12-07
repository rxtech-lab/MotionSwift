export const repositoryURL = 'https://github.com/rxtech-lab/MotionSwift';
export const docsURL = repositoryURL + '#readme';
// Latest GitHub release; keep in step with npm/cli/README.md.
export const releaseVersion = '1.2.2';
export const installCommand = 'npx @motionswift/cli render src/index.ts MyVideo out/video.mp4';

// `ratio` is the MotionSwift share of the Remotion baseline (time or memory) for the mini bar chart.
export const stats = [
  {value: 17.24, suffix: '×', decimals: 2, label: 'faster exports', ratio: 1 / 17.24, unit: 'time'},
  {value: 89.9, suffix: '%', decimals: 1, label: 'less memory', ratio: 0.101, unit: 'peak RSS'},
  {value: 5.92, suffix: '×', decimals: 2, label: 'real projects', ratio: 1 / 5.92, unit: 'time'},
  {value: 11.5, suffix: '×', decimals: 1, label: '3D scenes', ratio: 1 / 11.5, unit: 'time'},
];

// Seconds for full-resolution H.264 exports on an Apple M4 Max, eight workers per engine.
export const clips = [
  {name: 'BarChartAnim', remotion: 19.94, motionswift: 2.04, ssim: 0.9965},
  {name: 'BackgroundAurora', remotion: 15.36, motionswift: 1.87, ssim: 0.9947},
  {name: 'DynamicIsland', remotion: 19.84, motionswift: 2.68, ssim: 0.9995},
  {name: 'LowerThirdGlassCard', remotion: 16.91, motionswift: 2.43, ssim: 0.9963},
  {name: 'ShapeCircularProgress', remotion: 13.79, motionswift: 2.09, ssim: 0.998},
  {name: 'ProductDemo', remotion: 17.64, motionswift: 11.2, ssim: 0.9529},
];

export const comparisons = [
  {id: 'BackgroundAurora', title: 'Northern Lights Aurora', source: 'lifeprompt-team/remotion-scenes', note: 'Rotating blurred radial curtains, seeded stars'},
  {id: 'DynamicIsland', title: 'Dynamic Island Call Pill', source: 'zz41354899/SwiftClip', note: 'Unmodified TSX · chained springs, gradient avatar, drop shadow'},
  {id: 'BarChartAnim', title: 'Quarterly Revenue Bar Chart', source: 'RenderComp/free-remotion-templates', note: 'Unmodified TSX · staggered spring bars'},
  {id: 'LowerThirdGlassCard', title: 'Broadcast Lower-Third', source: 'RenderComp/free-remotion-templates', note: 'backdropFilter blur, radial glow, rounded clip'},
  {id: 'ShapeCircularProgress', title: 'Gradient Circular Progress', source: 'lifeprompt-team/remotion-scenes', note: 'SVG strokeDashoffset ring with linearGradient'},
  {id: 'ProductDemo', title: 'Acme Studio Product Demo', source: 'Alexwtlf/agentic-product-demo', note: 'OKLab token ramps, typing, SVG cursor'},
];

export const scenes = [
  {src: '/media/ThreeCrystalOrbit.png', title: 'Crystal Orbit'},
  {src: '/media/ThreeNeonCity.png', title: 'Neon City'},
  {src: '/media/ThreeProbeFleet.png', title: 'Probe Fleet (USDZ)'},
];

