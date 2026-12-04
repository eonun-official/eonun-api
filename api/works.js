/* Cloudflare Worker — Eonun 实时作品 API
   每次请求实时抓取网易云艺人专辑 + 每专辑首曲 ID，返回给主站。
   只转发元数据，不存音频。CORS 开放。 */

const ARTIST_ID = 32607946;
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
           "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
const HEADERS = { "User-Agent": UA, "Referer": "https://music.163.com/", "Accept": "application/json" };

// 人工补丁（与 fetch_works.py 同步）：不展示的专辑 / 指定播放曲目
const BLOCKLIST = new Set([242720338, 128202189, 362250023]);
const FORCE_SONG = {
  126773925: { songId: 1841482746, songName: "T H E L A S T W A R" },
  145344364: { songId: 1949353333, songName: "重 机 能" }
};

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Cache-Control": "no-store"
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJson(url, tries) {
  for (let i = 0; i < (tries || 3); i++) {
    try {
      const r = await fetch(url, { headers: HEADERS });
      const d = await r.json();
      if (d && d.code !== -462 && d.code !== -1) return d;
    } catch (e) {}
    await sleep(800 * (i + 1));
  }
  return null;
}

function bigCover(url, size) {
  if (!url) return "";
  return url.replace(/\?param=.*$/, "") + "?param=" + size + "y" + size;
}

function json(data, status) {
  return new Response(JSON.stringify(data), {
    status: status || 200,
    headers: Object.assign({ "Content-Type": "application/json; charset=utf-8" }, CORS)
  });
}

export default {
  async fetch(request, env, ctx) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS });
    }

    const url = new URL(request.url);
    if (url.pathname !== "/api/works") {
      return json({ error: "Not found. Use /api/works" }, 404);
    }

    try {
      const list = await getJson(
        "https://music.163.com/api/artist/albums/" + ARTIST_ID + "?limit=50&offset=0"
      );
      const raw = (list && list.hotAlbums) || [];

      const albums = [];
      for (const a of raw) {
        const ts = (a.publishTime || 0) / 1000;
        const dt = ts ? new Date(ts * 1000) : null;
        const song = await getJson("https://music.163.com/api/album/" + a.id, 4);
        const ad = song && (song.album || song.data || song);
        const tracks = (ad && ad.songs) || [];
        const first = tracks[0] || {};
        albums.push({
          id: a.id,
          title: (a.name || "").trim(),
          cover: bigCover(a.picUrl, 600),
          date: dt ? dt.getUTCFullYear() + "." + ("0" + (dt.getUTCMonth() + 1)).slice(-2) : "",
          year: dt ? String(dt.getUTCFullYear()) : "",
          label: (a.company || "").trim(),
          artists: (a.artists || []).map((x) => x.name).filter(Boolean),
          url: "https://music.163.com/album?id=" + a.id,
          songId: first.id || null,
          songName: (first.name || "").trim()
        });
        await sleep(150);
      }

      const out = albums.filter((a) => {
        if (!a.title || !a.cover || BLOCKLIST.has(a.id)) return false;
        const force = FORCE_SONG[a.id];
        if (force) { a.songId = force.songId; a.songName = force.songName; a.title = force.songName; }
        return true;
      });
      return json({ generatedAt: new Date().toISOString(), albums: out });
    } catch (e) {
      return json({ error: String(e) }, 502);
    }
  }
};
