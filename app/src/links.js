// A scene inside its own link: scene/#1{data}z. No account and no server, but
// whoever has the link has this version of the code, and only this one.
//
// `data` is the scene as JSON, deflated, in URL-safe base64. The 1 is the
// format's version. The z at the end is there because chat apps leave
// punctuation, such as base64's - and _, out of the links they detect.
const MAX_BYTES = 1_000_000; // unpacked; a tiny link can hold a huge file
const CLASS = /^[_\p{ID_Start}][_\p{ID_Continue}]*$/u;

/** Above this, some chat apps cut a link or refuse the message. */
export const LONG_LINK = 2000;

async function pipe(bytes, transform, limit = Infinity) {
  const reader = new Blob([bytes]).stream().pipeThrough(transform).getReader();
  const chunks = [];
  let size = 0;
  for (let next = await reader.read(); !next.done; next = await reader.read()) {
    size += next.value.length;
    if (size > limit) {
      reader.cancel().catch(() => {});
      throw new RangeError("too large");
    }
    chunks.push(next.value);
  }
  return new Uint8Array(await new Blob(chunks).arrayBuffer());
}

/** The path of a scene's link, relative to the site's base. */
export async function scenePath({ code, title, selection }) {
  const scene = { code, ...(title && { title }), ...(selection && { scene: selection }) };
  const bytes = await pipe(new TextEncoder().encode(JSON.stringify(scene)), new CompressionStream("deflate-raw"));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return `scene/#1${btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "")}z`;
}

/** The scene in a link's hash: { code, title, selection }. Errors are messages for people. */
export async function parseSceneHash(hash) {
  const text = hash.replace(/^#/, "");
  if (!text) throw new Error("This link has no scene in it.");
  if (/^[2-9]/.test(text)) throw new Error("This link was made by a newer version of the playground. Reload the page and try again.");
  let data;
  try {
    const [, base64] = text.match(/^1([\w-]+)z$/);
    const bytes = Uint8Array.from(atob(base64.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));
    data = JSON.parse(new TextDecoder("utf-8", { fatal: true })
      .decode(await pipe(bytes, new DecompressionStream("deflate-raw"), MAX_BYTES)));
  } catch (error) {
    if (error instanceof RangeError) throw new Error("The scene in this link is too large.");
    throw new Error("This link is incomplete. Long links are sometimes cut off when they are sent; ask for it again, "
      + "or for a link published to GitHub.");
  }
  if (typeof data?.code !== "string" || !data.code.trim()) throw new Error("This link has no scene in it.");
  return {
    code: data.code,
    title: typeof data.title === "string" ? data.title.trim().replace(/\s+/g, " ").slice(0, 80) : "",
    selection: typeof data.scene === "string" && CLASS.test(data.scene) ? data.scene : "",
  };
}
