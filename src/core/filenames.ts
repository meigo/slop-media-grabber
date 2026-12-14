import type { MediaItem, MediaKind } from "../shared/types";

const EXT_BY_TYPE: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/gif": "gif",
  "image/webp": "webp",
  "image/avif": "avif",
  "image/svg+xml": "svg",
  "image/bmp": "bmp",
  "image/tiff": "tiff",
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
  "video/x-m4v": "m4v",
  "audio/mpeg": "mp3",
  "audio/mp4": "m4a",
  "audio/x-m4a": "m4a",
  "audio/ogg": "ogg",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/flac": "flac",
};
const MEDIA_EXT = new Set(Object.values(EXT_BY_TYPE).concat("jpeg", "tif"));
const DEFAULT_EXT: Record<MediaKind, string> = { image: "jpg", video: "mp4", audio: "mp3" };

const ILLEGAL = /[/\\:*?"<>|\u0000-\u001f\u007f]/g;

function clean(name: string): string {
  // Whitespace first, so tabs and newlines become spaces rather than "-".
  return name.replace(/\s+/g, " ").replace(ILLEGAL, "-").replace(/^[\s.-]+|[\s.-]+$/g, "");
}

function truncate(s: string, max: number): string {
  const points = [...s];
  return points.length > max ? points.slice(0, max).join("").trimEnd() : s;
}

export function sanitizeFolderName(title: string, fallback: string): string {
  return truncate(clean(title), 100) || truncate(clean(fallback), 100) || "Media";
}

/** File name to show for a URL; never throws on malformed percent-encoding. */
export function displayName(url: string): string {
  if (url.startsWith("data:")) return "inline SVG";
  const name = url.split(/[?#]/)[0].split("/").pop() || url;
  try {
    return decodeURIComponent(name);
  } catch {
    return name;
  }
}

function splitExt(name: string): [string, string] {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? [name.slice(0, dot), name.slice(dot + 1).toLowerCase()] : [name, ""];
}

export function fileNameFor(item: MediaItem, index: number, contentType?: string): string {
  const typeExt = contentType ? EXT_BY_TYPE[contentType.split(";")[0].trim().toLowerCase()] : undefined;
  if (item.url.startsWith("data:image/svg+xml")) return `${item.site}-${String(index).padStart(3, "0")}.svg`;

  let segment = "";
  try {
    const path = new URL(item.url).pathname;
    segment = decodeURIComponent(path.slice(path.lastIndexOf("/") + 1));
  } catch {
    segment = "";
  }
  let [base, ext] = splitExt(clean(segment));
  base = truncate(base, 120);
  if (!MEDIA_EXT.has(ext)) {
    if (ext && !base) base = ext; // e.g. a file named ".hidden"
    ext = "";
  }
  if (typeExt && ext !== typeExt && !(ext === "jpeg" && typeExt === "jpg")) ext = typeExt;
  if (!ext) ext = DEFAULT_EXT[item.kind];
  if (!base) base = `${item.site}-${String(index).padStart(3, "0")}`;
  return `${base}.${ext}`;
}

/** Returns name, or name (2), (3)… so no two names in `taken` clash (case-insensitive, as on macOS). Adds it to `taken`. */
export function uniqueName(name: string, taken: Set<string>): string {
  const [base, ext] = splitExt(name);
  let candidate = name;
  for (let n = 2; taken.has(candidate.toLowerCase()); n++) candidate = ext ? `${base} (${n}).${ext}` : `${base} (${n})`;
  taken.add(candidate.toLowerCase());
  return candidate;
}

/** Short type label for a tile: JPG, PNG, WEBP, MP4… from the URL; the kind (IMAGE, VIDEO, AUDIO) when it can't tell. */
export function fileType(item: MediaItem): string {
  if (item.url.startsWith("data:image/svg+xml")) return "SVG";
  let ext = "";
  try {
    const u = new URL(item.url);
    ext = splitExt(u.pathname.slice(u.pathname.lastIndexOf("/") + 1))[1];
    if (!MEDIA_EXT.has(ext)) ext = (u.searchParams.get("format") ?? "").toLowerCase();
  } catch {
    ext = "";
  }
  if (ext === "jpeg") ext = "jpg";
  if (ext === "tif") ext = "tiff";
  return MEDIA_EXT.has(ext) ? ext.toUpperCase() : item.kind.toUpperCase();
}
