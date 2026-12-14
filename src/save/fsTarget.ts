/** Creates `name` under root, or `name (2)`, `name (3)`… if it exists. Never reuses an existing folder. */
export async function createUniqueDir(root: FileSystemDirectoryHandle, name: string): Promise<FileSystemDirectoryHandle> {
  for (let n = 1; ; n++) {
    const candidate = n === 1 ? name : `${name} (${n})`;
    try {
      await root.getDirectoryHandle(candidate);
    } catch (e) {
      if ((e as DOMException).name === "NotFoundError") return root.getDirectoryHandle(candidate, { create: true });
      if ((e as DOMException).name !== "TypeMismatchError") throw e; // a file has that name: try the next one
    }
  }
}

/** Writes a new file; if writing fails, nothing is left behind (no empty file to clash with a retry). */
export async function writeFile(dir: FileSystemDirectoryHandle, name: string, data: Blob): Promise<void> {
  const handle = await dir.getFileHandle(name, { create: true });
  let writable: FileSystemWritableFileStream | null = null;
  try {
    writable = await handle.createWritable();
    await writable.write(data);
    await writable.close();
  } catch (e) {
    await writable?.abort().catch(() => {});
    await dir.removeEntry(name).catch(() => {});
    throw e;
  }
}

export async function existingNames(dir: FileSystemDirectoryHandle): Promise<Set<string>> {
  const names = new Set<string>();
  for await (const name of dir.keys()) names.add(name.toLowerCase());
  return names;
}
