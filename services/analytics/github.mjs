import { boundedJson } from "./access.mjs";
const URL = "https://api.github.com/repos/yagues1/duovra/releases";
const UNAVAILABLE = { githubDownloads: null, githubObservedAt: null };
// Conteo acumulado de todos los assets publicados (incluye descargas repetidas,
// actualizaciones y archivos auxiliares); no representa usuarios o un periodo.
export async function githubDownloads({ fetcher = fetch, now = Date.now(), token } = {}) {
  let total = 0;
  const seen = new Set();
  const headers = { Accept: "application/vnd.github+json", "User-Agent": "Duovra-Analytics", "X-GitHub-Api-Version": "2022-11-28" };
  if (typeof token === "string" && token.length > 0) headers.Authorization = "Bearer " + token;
  try {
    // Deadline total, sin reintentos ni caché de estadísticas.
    const signal = AbortSignal.timeout(6_000);
    for (let page = 1; page <= 5; page++) {
      const response = await fetcher(URL + "?per_page=100&page=" + page, {
        headers, redirect: "manual", cache: "no-store", signal
      });
      if (!response.ok) return { ...UNAVAILABLE };
      const releases = await boundedJson(response, 5_000_000);
      if (!Array.isArray(releases) || releases.length > 100) return { ...UNAVAILABLE };
      for (const release of releases) {
        if (release?.draft === true) continue;
        if (!Array.isArray(release?.assets) || release.assets.length >= 100) return { ...UNAVAILABLE };
        for (const asset of release.assets) {
          if (!Number.isSafeInteger(asset?.id) || seen.has(asset.id) || !Number.isSafeInteger(asset.download_count) || asset.download_count < 0) return { ...UNAVAILABLE };
          seen.add(asset.id);
          total += asset.download_count;
          if (!Number.isSafeInteger(total)) return { ...UNAVAILABLE };
        }
      }
      if (releases.length < 100 && !/rel="next"/.test(response.headers.get("Link") ?? "")) {
        return { githubDownloads: total, githubObservedAt: new Date(now).toISOString() };
      }
    }
  } catch {
    // La caída o limitación de GitHub nunca se convierte en cero descargas.
  }
  return { ...UNAVAILABLE };
}
