// Runs for every request (run_worker_first in wrangler.jsonc), for two jobs.
//
// The site was browser2agent.whirlwin.io before the extension was renamed
// tab2agent. That hostname still points here so old links keep working, and
// each request to it is sent on to the same path on the new hostname.
//
// Static assets answer a Range request with the whole file and a 200, and
// Safari will not play a video from a server that does that, so for
// /demo.mp4 this answers byte ranges itself with a 206. Every other path is
// served as a plain asset.
const OLD_HOST = "browser2agent.whirlwin.io";
const NEW_ORIGIN = "https://tab2agent.whirlwin.io";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.hostname === OLD_HOST) return Response.redirect(NEW_ORIGIN + url.pathname + url.search, 301);
    if (url.pathname !== "/demo.mp4") return env.ASSETS.fetch(request);

    const asset = await env.ASSETS.fetch(request);
    const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("Range") || "");
    if (asset.status !== 200 || !range || (!range[1] && !range[2])) return asset;

    const body = await asset.arrayBuffer();
    const size = body.byteLength;
    // "bytes=-N" is the last N bytes; "bytes=N-" runs to the end.
    let start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    let end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    const headers = new Headers(asset.headers);
    headers.set("Accept-Ranges", "bytes");
    if (start >= size || start > end) {
      headers.set("Content-Range", `bytes */${size}`);
      headers.delete("Content-Length");
      return new Response(null, { status: 416, headers });
    }
    headers.set("Content-Range", `bytes ${start}-${end}/${size}`);
    headers.set("Content-Length", String(end - start + 1));
    return new Response(request.method === "HEAD" ? null : body.slice(start, end + 1), { status: 206, headers });
  },
};
