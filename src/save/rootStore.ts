import { get, set } from "idb-keyval";

// The root folder handle lives in IndexedDB; Chrome keeps the handle but may ask for permission again.
// Not unit-tested: it is a thin layer over browser-only APIs.

const KEY = "root";

export async function getRoot(): Promise<FileSystemDirectoryHandle | null> {
  return (await get<FileSystemDirectoryHandle>(KEY)) ?? null;
}

/** Must run in a click handler. */
export async function pickRoot(): Promise<FileSystemDirectoryHandle> {
  const handle = await window.showDirectoryPicker({ id: "slop-refs", mode: "readwrite" });
  await set(KEY, handle);
  return handle;
}

export async function rootPermission(h: FileSystemDirectoryHandle): Promise<PermissionState> {
  return h.queryPermission({ mode: "readwrite" });
}

/** Must run in a click handler. */
export async function requestRootPermission(h: FileSystemDirectoryHandle): Promise<boolean> {
  return (await h.requestPermission({ mode: "readwrite" })) === "granted";
}
