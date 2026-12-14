// The node globals a tool uses, declared here rather than by installing @types/node: the type
// check runs the site scripts and the tools together with the browser and DOM libs, and these are
// the few names a Node process adds on top. Keeping them here means one source of truth for the
// shape of node's API in this repo, and a tool that reaches for something not declared here is
// told about it rather than silently given an `any` from a library.
declare const require: {
  (id: string): any;
  main: any;
  resolve(id: string): string;
  cache: any;
};
declare const module: { exports: any };
declare const exports: any;
declare const __dirname: string;
declare const __filename: string;
declare const process: {
  env: Record<string, string | undefined>;
  argv: string[];
  exit(code?: number): never;
  exitCode?: number;
  cwd(): string;
  stdout: { write(s: string): boolean };
  stderr: { write(s: string): boolean };
};
declare const Buffer: any;
declare const global: any;
declare const setTimeout: (fn: (...a: any[]) => void, ms?: number) => any;
declare const clearTimeout: (id: any) => void;
declare const setInterval: (fn: (...a: any[]) => void, ms?: number) => any;
declare const clearInterval: (id: any) => void;
declare const console: {
  log(...a: any[]): void;
  error(...a: any[]): void;
  warn(...a: any[]): void;
};

// The node modules the tools require. Declared as existing rather than typed: this repo checks
// the code it writes, not node's own API, and installing @types/node to get these would make the
// check depend on a library that says what node does instead of what this repo uses.
declare module "fs" {
  const fs: any;
  export = fs;
}
declare module "vm" {
  const vm: any;
  export = vm;
}
declare module "path" {
  const path: any;
  export = path;
}
declare module "os" {
  const os: any;
  export = os;
}
declare module "child_process" {
  const cp: any;
  export = cp;
}
declare module "url" {
  const url: any;
  export = url;
}
