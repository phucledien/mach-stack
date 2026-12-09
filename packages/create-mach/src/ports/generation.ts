export type Digest = (contents: string) => string;
export type DirectoryIdentity = Readonly<{ directory: boolean; symlink: boolean; dev: number; ino: number }>;
export type GenerationIO = Readonly<{
  join: (...parts: string[]) => string;
  realpath: (path: string) => string;
  stat: (path: string) => DirectoryIdentity;
  mkdirExclusive: (path: string) => void;
  writeExclusive: (path: string, contents: string) => void;
}>;
