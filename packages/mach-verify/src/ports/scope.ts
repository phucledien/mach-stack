export type ScopeIO = Readonly<{
  realpath: (path: string) => string;
  git: (root: string, ...args: string[]) => string;
  isFile: (path: string) => boolean;
  join: (...paths: string[]) => string;
}>;
