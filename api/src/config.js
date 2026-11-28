// Public addresses from the SITE_URL and IMAGE_ORIGIN vars, defaulting to the request origin.
const state = { site: '', images: '' };

export function configure(env, requestUrl) {
  const origin = new URL(requestUrl).origin;
  const clean = (v) =>
    String(v ?? '')
      .trim()
      .replace(/\/+$/, '');
  state.site = clean(env.SITE_URL) || origin;
  state.images = clean(env.IMAGE_ORIGIN) || origin;
}

export const siteUrl = () => state.site;
export const imageOrigin = () => state.images;
