// In-memory stand-in for FileSystemDirectoryHandle: just the calls the saver makes.
// Lookups are case-insensitive, like the default macOS file system.

export class FakeFile {
  data: Blob | null = null;
  name: string;
  constructor(name: string) {
    this.name = name;
  }
}

export class FakeDir {
  readonly kind = "directory";
  children = new Map<string, FakeDir | FakeFile>();
  name: string;
  /** Test switch: writes in this directory and its new subdirectories throw (e.g. disk full). */
  failWrites = false;
  constructor(name: string) {
    this.name = name;
  }

  private find(name: string) {
    for (const [k, v] of this.children) if (k.toLowerCase() === name.toLowerCase()) return v;
    return undefined;
  }

  async getDirectoryHandle(name: string, opts: { create?: boolean } = {}): Promise<FakeDir> {
    const found = this.find(name);
    if (found instanceof FakeDir) return found;
    if (found) throw new DOMException("not a directory", "TypeMismatchError");
    if (!opts.create) throw new DOMException("not found", "NotFoundError");
    const dir = new FakeDir(name);
    dir.failWrites = this.failWrites;
    this.children.set(name, dir);
    return dir;
  }

  async getFileHandle(name: string, opts: { create?: boolean } = {}) {
    let file = this.find(name);
    if (file instanceof FakeDir) throw new DOMException("is a directory", "TypeMismatchError");
    if (!file) {
      if (!opts.create) throw new DOMException("not found", "NotFoundError");
      file = new FakeFile(name);
      this.children.set(name, file);
    }
    const f = file;
    const failWrites = this.failWrites;
    return {
      kind: "file",
      name,
      async createWritable() {
        let data: Blob | null = null;
        return {
          async write(blob: Blob) {
            if (failWrites) throw new DOMException("disk full", "QuotaExceededError");
            data = blob;
          },
          async abort() {},
          async close() {
            f.data = data;
          },
        };
      },
    };
  }

  async removeEntry(name: string) {
    for (const k of this.children.keys()) if (k.toLowerCase() === name.toLowerCase()) this.children.delete(k);
  }

  async *keys() {
    yield* this.children.keys();
  }

  /** Test helper: file names in this directory. */
  files(): string[] {
    return [...this.children.values()].filter((c) => c instanceof FakeFile).map((c) => c.name);
  }
  dirs(): string[] {
    return [...this.children.values()].filter((c) => c instanceof FakeDir).map((c) => c.name);
  }
}

export const asHandle = (d: FakeDir) => d as unknown as FileSystemDirectoryHandle;
