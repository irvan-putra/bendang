// Type declarations for the check only (tsc). Names defined by index.html or other pages, and loose DOM lookups.
// Nothing here is shipped or changes the game.
declare var ELEV: any;
declare var HEXB: any;
declare var HEXOUTLINES: any;
declare var PROJ: any;
declare var TCOLOR: any;
declare var VERSION: any;
declare var WORLD2: any;
declare var alongPts: any;
declare var bendangPan: any;
declare var bendangView: any;
declare var fmtFood: any;
declare var fmtMoney: any;
declare var fmtProd: any;
declare var gameBar: any;
declare var landPt: any;
declare var outlineEls: any;
declare var outlinePath: any;
declare var projLL: any;
declare var reprojApply: any;
declare var voyagePts: any;
declare var worldLandD: any;
declare var worldOn: any;
declare var worldSync: any;
declare var WORLD: any;
interface Window {
  BENDANG_TILTBALL: any;
  VEH_P: any;
  WORLD_VIEW: any;
  bendangPan: any;
  bendangView: any;
  diagnostics: any;
  gameBar: any;
  outlinePath: any;
  webkitAudioContext: any;
  worldLandD: any;
  worldSync: any;
  [k: string]: any;
}
interface Document { getElementById(id: string): any; querySelector(s: string): any; }
interface EventTarget { value?: any; [k: string]: any; }
// horizon-world.js is left out of the check: it redeclares WLON for its standalone lab pages.
