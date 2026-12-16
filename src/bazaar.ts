import type { App, Review, Stats } from "./types";

const REVIEWS_URL = "https://sandoghche.cafebazaar.ir/api/v0/reviews/";
const MAX_PAGES = 3;

export const appUrl = (app: App) => `https://cafebazaar.ir/app/${app.package}`;

export class BazaarClient {
  async newReviews(app: App, seen: Set<number>, readAll: boolean): Promise<Review[]> {
    const found: Review[] = [];
    let url: string | null = `${REVIEWS_URL}?is_replied=false`;

    for (let page = 0; url && page < MAX_PAGES; page++) {
      const response: Response = await fetch(url, { headers: { "CAFEBAZAAR-PISHKHAN-API-SECRET": app.token } });
      if (!response.ok) throw new Error(`reviews HTTP ${response.status}`);

      const body = await response.json<{ next: string | null; results: Review[] }>();
      const fresh = body.results.filter((r) => !seen.has(r.id));
      found.push(...fresh);
      // Assumes newest-first ordering, which the docs do not guarantee
      url = fresh.length || readAll ? body.next : null;
    }
    return found;
  }

  // Public page scraping: not an official API, may break when the markup changes
  async stats(app: App): Promise<Stats> {
    const response = await fetch(`${appUrl(app)}?l=en`);
    if (!response.ok) throw new Error(`app page HTTP ${response.status}`);

    const html = await response.text();
    const text = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, " ").replace(/<[^>]+>/g, " ");
    const number = (pattern: RegExp) => {
      const match = html.match(pattern);
      return match ? Number(match[1]) : null;
    };

    return {
      installs: text.match(/Install\s*:?\s*(\+?\s*[\d.,]+\s*(?:Thousand|Million|[KM])?\+?)/i)?.[1].trim() ?? null,
      rating: number(/"ratingValue"\s*:\s*"?([\d.]+)/),
      ratingCount: number(/"ratingCount"\s*:\s*"?(\d+)/),
    };
  }
}
