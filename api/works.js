/* Vercel Serverless Function — 实时转发网易云艺人专辑数据
   前端（GitHub Pages）每次刷新调用本接口，拿到最新专辑与封面。
   只做转发，不存任何音频；CORS 开放给任意来源。 */

const ARTIST_ID = 32607946;
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
           "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

function bigCover(url, size) {
  if (!url) return "";
  return url.replace(/\?param=.*$/, "") + "?param=" + size + "y" + size;
}

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") { res.status(204).end(); return; }
  res.setHeader("Cache-Control", "no-store");

  try {
    const r = await fetch(
      "https://music.163.com/api/artist/albums/" + ARTIST_ID + "?limit=50&offset=0",
      { headers: { "User-Agent": UA, "Referer": "https://music.163.com/", "Accept": "application/json" } }
    );
    const d = await r.json();
    const raw = d.hotAlbums || [];

    const albums = raw.map(function (a) {
      const ts = (a.publishTime || 0) / 1000;
      const dt = ts ? new Date(ts * 1000) : null;
      const date = dt
        ? dt.getUTCFullYear() + "." + ("0" + (dt.getUTCMonth() + 1)).slice(-2)
        : "";
      return {
        id: a.id,
        title: (a.name || "").trim(),
        cover: bigCover(a.picUrl, 600),
        date: date,
        year: dt ? String(dt.getUTCFullYear()) : "",
        label: (a.company || "").trim(),
        artists: (a.artists || []).map(function (x) { return x.name; }).filter(Boolean),
        url: "https://music.163.com/album?id=" + a.id
      };
    }).filter(function (a) { return a.title && a.cover; });

    res.status(200).json({ generatedAt: new Date().toISOString(), albums: albums });
  } catch (e) {
    res.status(502).json({ error: String(e) });
  }
}
