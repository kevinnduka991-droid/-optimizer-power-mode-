import {Image} from 'react-native';
import {SUPABASE_ANON_KEY, SUPABASE_URL, isCloudConfigured} from './config';

/** An ad sold directly by the owner and managed in the `sponsor_ads` table. */
export interface SponsorAd {
  id: string;
  advertiser: string;
  headline: string;
  body: string;
  button_label: string;
  link_url: string;
  image_url: string | null;
}

const COLUMNS =
  'id,advertiser,headline,body,button_label,link_url,image_url';

const headers = {
  apikey: SUPABASE_ANON_KEY,
  'Content-Type': 'application/json',
};

function request(path: string, init: RequestInit = {}): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6_000);
  return fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers,
    signal: controller.signal,
  }).finally(() => clearTimeout(timer));
}

const isHttps = (url: unknown): url is string =>
  typeof url === 'string' && url.startsWith('https://');

/** One live ad chosen at random, or null. Nothing about the user is sent. */
export async function loadSponsor(): Promise<SponsorAd | null> {
  if (!isCloudConfigured()) {
    return null;
  }
  try {
    const response = await request(`sponsor_ads?select=${COLUMNS}&limit=50`);
    if (!response.ok) {
      return null;
    }
    const ads = ((await response.json()) as SponsorAd[]).filter(ad =>
      isHttps(ad.link_url),
    );
    const ad = ads[Math.floor(Math.random() * ads.length)];
    if (!ad) {
      return null;
    }
    const hasImage =
      isHttps(ad.image_url) &&
      (await Image.prefetch(ad.image_url).catch(() => false));
    return {...ad, image_url: hasImage ? ad.image_url : null};
  } catch {
    return null;
  }
}

/** Adds one to the ad's view or tap total. */
export function countSponsor(ad: SponsorAd, event: 'view' | 'tap'): void {
  request('rpc/count_sponsor_ad', {
    method: 'POST',
    body: JSON.stringify({ad: ad.id, event}),
  }).catch(() => undefined);
}
