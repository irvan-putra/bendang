// Type declarations for the check only (tsc). Names defined by index.html or other pages, and loose DOM lookups.
// Nothing here is shipped or changes the game.
declare var bendangPan: any;
declare var bendangView: any;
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
interface Document {
  getElementById(id: string): any;
  querySelector(s: string): any;
}
interface EventTarget {
  value?: any;
  [k: string]: any;
}

interface Element {
  setAttribute(name: string, value: string | number): void;
}
interface DOMStringMap {
  [name: string]: any;
}
