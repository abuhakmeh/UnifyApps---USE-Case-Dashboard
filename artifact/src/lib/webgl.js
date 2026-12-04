// WebGL is optional: the catalog must work in browsers that block it.
let cached = null;
export function webglSupported() {
  if (cached !== null) return cached;
  try {
    const c = document.createElement("canvas");
    const gl = c.getContext("webgl2") || c.getContext("webgl") || c.getContext("experimental-webgl");
    cached = Boolean(gl);
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
  } catch { cached = false; }
  return cached;
}
