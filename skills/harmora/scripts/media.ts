import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import type { WebMediaItem } from "../src/core/types";
import { getStringFlag, parseArgs, resolveProjectDir } from "./shared";

const USER_AGENT = "Harmora/0.3 (https://github.com/harmora; open-source explainer video skill)";

function sanitizeId(raw: string): string {
  return (
    raw
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, "-")
      .replace(/^-+|-+$/g, "") || "asset"
  );
}

function stripHtml(html: string): string {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

async function fetchJson<T>(url: string, headers: Record<string, string> = {}): Promise<T> {
  const resp = await fetch(url, {
    headers: {
      "User-Agent": USER_AGENT,
      Accept: "application/json",
      ...headers,
    },
  });
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status} for ${url}: ${await resp.text()}`);
  }
  return (await resp.json()) as T;
}

async function downloadToFile(url: string, outPath: string, headers: Record<string, string> = {}): Promise<void> {
  const resp = await fetch(url, {
    headers: {
      "User-Agent": USER_AGENT,
      ...headers,
    },
  });
  if (!resp.ok) {
    throw new Error(`Failed downloading ${url} (${resp.status})`);
  }
  const buf = Buffer.from(await resp.arrayBuffer());
  if (buf.length < 512) {
    throw new Error(`Downloaded file too small (${buf.length} bytes) from ${url}`);
  }
  fs.writeFileSync(outPath, buf);
}

interface CommonsPage {
  title: string;
  imageinfo?: Array<{
    url?: string;
    thumburl?: string;
    descriptionurl?: string;
    mime?: string;
    width?: number;
    height?: number;
    size?: number;
    extmetadata?: {
      Artist?: { value?: string };
      LicenseShortName?: { value?: string };
    };
  }>;
}

async function searchWikimediaImage(query: string): Promise<{
  downloadUrl: string;
  sourceUrl: string;
  title: string;
  author?: string;
  license?: string;
}> {
  const api =
    "https://commons.wikimedia.org/w/api.php?" +
    new URLSearchParams({
      action: "query",
      generator: "search",
      gsrnamespace: "6",
      gsrsearch: `${query} filetype:bitmap`,
      gsrlimit: "10",
      prop: "imageinfo",
      iiprop: "url|mime|size|extmetadata",
      iiurlwidth: "1600",
      format: "json",
    }).toString();

  const data = await fetchJson<{ query?: { pages?: Record<string, CommonsPage> } }>(api);
  const pages = Object.values(data.query?.pages ?? {});

  const candidates = pages
    .map((p) => ({ title: p.title, info: p.imageinfo?.[0] }))
    .filter((c) => {
      const mime = c.info?.mime ?? "";
      const w = c.info?.width ?? 0;
      const h = c.info?.height ?? 0;
      return (
        (mime === "image/jpeg" || mime === "image/png" || mime === "image/webp") &&
        w >= 720 &&
        h >= 400
      );
    })
    .sort((a, b) => {
      const aLand = (a.info?.width ?? 0) >= (a.info?.height ?? 0) ? 1 : 0;
      const bLand = (b.info?.width ?? 0) >= (b.info?.height ?? 0) ? 1 : 0;
      if (aLand !== bLand) return bLand - aLand;
      return (b.info?.width ?? 0) - (a.info?.width ?? 0);
    });

  const best = candidates[0];
  if (!best?.info) {
    throw new Error(`No suitable Wikimedia Commons bitmap image found for "${query}".`);
  }

  return {
    downloadUrl: best.info.thumburl || best.info.url || "",
    sourceUrl: best.info.descriptionurl || best.info.url || "",
    title: best.title.replace(/^File:/, "").replace(/\.[^.]+$/, ""),
    author: best.info.extmetadata?.Artist?.value
      ? stripHtml(best.info.extmetadata.Artist.value).slice(0, 60)
      : undefined,
    license: best.info.extmetadata?.LicenseShortName?.value
      ? stripHtml(best.info.extmetadata.LicenseShortName.value)
      : "Wikimedia Commons",
  };
}

async function searchWikimediaVideo(query: string): Promise<{
  downloadUrl: string;
  sourceUrl: string;
  title: string;
  author?: string;
  license?: string;
}> {
  const api =
    "https://commons.wikimedia.org/w/api.php?" +
    new URLSearchParams({
      action: "query",
      generator: "search",
      gsrnamespace: "6",
      gsrsearch: `${query} filetype:video`,
      gsrlimit: "10",
      prop: "imageinfo",
      iiprop: "url|mime|size|extmetadata",
      format: "json",
    }).toString();

  const data = await fetchJson<{ query?: { pages?: Record<string, CommonsPage> } }>(api);
  const pages = Object.values(data.query?.pages ?? {});

  const candidates = pages
    .map((p) => ({ title: p.title, info: p.imageinfo?.[0] }))
    .filter((c) => {
      const mime = c.info?.mime ?? "";
      const size = c.info?.size ?? 0;
      return mime.startsWith("video/") && Boolean(c.info?.url) && size > 0 && size < 45 * 1024 * 1024;
    })
    .sort((a, b) => (a.info?.size ?? 0) - (b.info?.size ?? 0));

  const best = candidates[0];
  if (!best?.info?.url) {
    throw new Error(`No suitable Wikimedia Commons video found for "${query}".`);
  }

  return {
    downloadUrl: best.info.url,
    sourceUrl: best.info.descriptionurl || best.info.url,
    title: best.title.replace(/^File:/, "").replace(/\.[^.]+$/, ""),
    author: best.info.extmetadata?.Artist?.value
      ? stripHtml(best.info.extmetadata.Artist.value).slice(0, 60)
      : undefined,
    license: best.info.extmetadata?.LicenseShortName?.value
      ? stripHtml(best.info.extmetadata.LicenseShortName.value)
      : "Wikimedia Commons",
  };
}

async function searchPexelsImage(query: string, apiKey: string) {
  const data = await fetchJson<{
    photos?: Array<{
      url: string;
      alt?: string;
      photographer?: string;
      src?: { large2x?: string; original?: string };
    }>;
  }>(`https://api.pexels.com/v1/search?query=${encodeURIComponent(query)}&per_page=5&orientation=landscape`, {
    Authorization: apiKey,
  });
  const p = data.photos?.[0];
  if (!p?.src?.large2x && !p?.src?.original) return null;
  return {
    downloadUrl: p.src.large2x || p.src.original!,
    sourceUrl: p.url,
    title: p.alt || query,
    author: p.photographer,
    license: "Pexels License",
  };
}

async function searchPexelsVideo(query: string, apiKey: string) {
  const data = await fetchJson<{
    videos?: Array<{
      url: string;
      user?: { name?: string };
      video_files?: Array<{ link: string; width?: number; file_type?: string }>;
    }>;
  }>(`https://api.pexels.com/videos/search?query=${encodeURIComponent(query)}&per_page=5&orientation=landscape`, {
    Authorization: apiKey,
  });
  const v = data.videos?.[0];
  const file =
    v?.video_files?.find((f) => (f.width ?? 0) >= 1080 && (f.width ?? 0) <= 1920) ||
    v?.video_files?.[0];
  if (!file?.link || !v) return null;
  return {
    downloadUrl: file.link,
    sourceUrl: v.url,
    title: query,
    author: v.user?.name,
    license: "Pexels License",
  };
}

async function fetchWikipediaCommentary(query: string): Promise<{
  quote: string;
  title: string;
  sourceUrl: string;
}> {
  const searchUrl =
    "https://en.wikipedia.org/w/api.php?" +
    new URLSearchParams({
      action: "query",
      list: "search",
      srsearch: query,
      srlimit: "3",
      format: "json",
    }).toString();

  const searchRes = await fetchJson<{
    query?: { search?: Array<{ title: string }> };
  }>(searchUrl);

  const pageTitle = searchRes.query?.search?.[0]?.title;
  if (!pageTitle) {
    throw new Error(`No Wikipedia article found for "${query}".`);
  }

  const summaryUrl = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
    pageTitle.replace(/ /g, "_")
  )}`;
  const summary = await fetchJson<{
    title: string;
    extract?: string;
    content_urls?: { desktop?: { page?: string } };
  }>(summaryUrl);

  const rawExtract = (summary.extract || "").trim();
  const firstSentence = rawExtract.split(/(?<=[.!?])\s+/)[0] || rawExtract;
  let quote = firstSentence;
  if (firstSentence.length > 165) {
    const cut = firstSentence.slice(0, 162);
    const lastSpace = cut.lastIndexOf(" ");
    quote = `${(lastSpace > 80 ? cut.slice(0, lastSpace) : cut).trim()}...`;
  }

  if (!quote) {
    throw new Error(`Wikipedia summary empty for "${pageTitle}".`);
  }

  return {
    quote,
    title: summary.title || pageTitle,
    sourceUrl:
      summary.content_urls?.desktop?.page ||
      `https://en.wikipedia.org/wiki/${encodeURIComponent(pageTitle.replace(/ /g, "_"))}`,
  };
}

function upsertManifest(mediaDir: string, item: WebMediaItem): void {
  const manifestPath = path.join(mediaDir, "manifest.json");
  let list: WebMediaItem[] = [];
  if (fs.existsSync(manifestPath)) {
    try {
      list = JSON.parse(fs.readFileSync(manifestPath, "utf8")) as WebMediaItem[];
    } catch {
      list = [];
    }
  }
  const idx = list.findIndex((x) => x.id === item.id);
  if (idx >= 0) list[idx] = item;
  else list.push(item);
  fs.writeFileSync(manifestPath, JSON.stringify(list, null, 2));
}

async function main() {
  const { flags } = parseArgs(process.argv.slice(2));
  const projectDir = resolveProjectDir(flags);
  const type = (getStringFlag(flags, "type") || "").toLowerCase();
  const id = sanitizeId(getStringFlag(flags, "id") || "");
  const query = getStringFlag(flags, "query");
  const directUrl = getStringFlag(flags, "url");
  const maxSec = Math.max(2, Math.min(20, parseInt(getStringFlag(flags, "max-sec") || "8", 10) || 8));

  if (!type || !["image", "video", "commentary"].includes(type)) {
    throw new Error("Missing or invalid --type <image|video|commentary>.");
  }

  const mediaDir = path.join(projectDir, "media");
  fs.mkdirSync(mediaDir, { recursive: true });
  const pexelsKey = process.env.PEXELS_API_KEY;

  if (type === "commentary") {
    const manualQuote = getStringFlag(flags, "quote");
    let item: WebMediaItem;
    if (manualQuote) {
      const source = getStringFlag(flags, "source") || "Web Commentary";
      const author = getStringFlag(flags, "author");
      item = {
        id,
        type: "commentary",
        sourceUrl: directUrl || "",
        title: source,
        author,
        quote: manualQuote,
        attribution: author ? `${author} · ${source}` : source,
      };
    } else {
      if (!query) throw new Error("Missing --query or --quote for commentary.");
      const wiki = await fetchWikipediaCommentary(query);
      item = {
        id,
        type: "commentary",
        sourceUrl: wiki.sourceUrl,
        title: wiki.title,
        author: "Wikipedia",
        license: "CC BY-SA 4.0",
        quote: wiki.quote,
        attribution: `Wikipedia · ${wiki.title}`,
      };
    }

    upsertManifest(mediaDir, item);
    console.log(JSON.stringify(item, null, 2));
    return;
  }

  if (!directUrl && !query) {
    throw new Error(`Missing --query or --url for --type ${type}.`);
  }

  const tmpPath = path.join(mediaDir, `.tmp-${id}`);
  try {
    if (type === "image") {
      let meta = directUrl
        ? {
            downloadUrl: directUrl,
            sourceUrl: directUrl,
            title: query || id,
            author: getStringFlag(flags, "author"),
            license: "Web",
          }
        : pexelsKey
          ? (await searchPexelsImage(query!, pexelsKey)) ?? (await searchWikimediaImage(query!))
          : await searchWikimediaImage(query!);

      await downloadToFile(meta.downloadUrl, tmpPath);
      const outName = `${id}.jpg`;
      const outPath = path.join(mediaDir, outName);

      const ff = spawnSync(
        "ffmpeg",
        ["-y", "-i", tmpPath, "-vf", "scale='min(1600,iw)':-2", "-q:v", "3", outPath],
        { encoding: "utf8" }
      );
      if (ff.status !== 0) {
        throw new Error(`ffmpeg failed normalizing image:\n${ff.stderr}`);
      }

      const item: WebMediaItem = {
        id,
        type: "image",
        localFile: `media/${outName}`,
        sourceUrl: meta.sourceUrl,
        title: meta.title,
        author: meta.author,
        license: meta.license,
        attribution: meta.author ? `${meta.author} (${meta.license ?? "Web"})` : meta.license ?? "Web",
      };
      upsertManifest(mediaDir, item);
      console.log(JSON.stringify(item, null, 2));
      return;
    }

    // Video clip
    let meta = directUrl
      ? {
          downloadUrl: directUrl,
          sourceUrl: directUrl,
          title: query || id,
          author: getStringFlag(flags, "author"),
          license: "Web",
        }
      : pexelsKey
        ? (await searchPexelsVideo(query!, pexelsKey)) ?? (await searchWikimediaVideo(query!))
        : await searchWikimediaVideo(query!);

    await downloadToFile(meta.downloadUrl, tmpPath);
    const outName = `${id}.mp4`;
    const outPath = path.join(mediaDir, outName);

    const ff = spawnSync(
      "ffmpeg",
      [
        "-y",
        "-i",
        tmpPath,
        "-t",
        String(maxSec),
        "-vf",
        "scale='min(1280,iw)':-2:flags=lanczos,fps=30",
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-preset",
        "fast",
        "-crf",
        "22",
        "-an",
        outPath,
      ],
      { encoding: "utf8" }
    );
    if (ff.status !== 0) {
      throw new Error(`ffmpeg failed transcoding web video:\n${ff.stderr}`);
    }

    const item: WebMediaItem = {
      id,
      type: "video",
      localFile: `media/${outName}`,
      sourceUrl: meta.sourceUrl,
      title: meta.title,
      author: meta.author,
      license: meta.license,
      attribution: meta.author ? `${meta.author} (${meta.license ?? "Web"})` : meta.license ?? "Web",
    };
    upsertManifest(mediaDir, item);
    console.log(JSON.stringify(item, null, 2));
  } finally {
    fs.rmSync(tmpPath, { force: true });
  }
}

main().catch((err) => {
  console.error("[harmora:media] Error:", err);
  process.exit(1);
});
