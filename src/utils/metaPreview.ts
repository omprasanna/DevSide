export interface PageMetaData {
  url: string;
  title: string;
  description: string;
  canonical: string;
  favicon: string;
  themeColor: string;
  ogTitle: string;
  ogDescription: string;
  ogImage: string;
  ogSiteName: string;
  twitterCard: string;
  twitterTitle: string;
  twitterDescription: string;
  twitterImage: string;
}

export interface ResolvedSocialCard {
  host: string;
  displayUrl: string;
  googleTitle: string;
  googleDescription: string;
  socialTitle: string;
  socialDescription: string;
  socialImage: string;
  siteName: string;
  twitterCardType: string;
  warnings: string[];
}

export const EMPTY_META: PageMetaData = {
  url: 'https://example.com/devside',
  title: 'DevSide — Offline Side-Panel Dev Toolkit',
  description: 'Format JSON, decode JWTs, audit pages, capture full screenshots, and test APIs right inside your browser side panel.',
  canonical: '',
  favicon: '',
  themeColor: '#0ea5e9',
  ogTitle: '',
  ogDescription: '',
  ogImage: '',
  ogSiteName: '',
  twitterCard: 'summary_large_image',
  twitterTitle: '',
  twitterDescription: '',
  twitterImage: '',
};

export function resolveSocialCard(meta: PageMetaData): ResolvedSocialCard {
  let host = 'example.com';
  let displayUrl = meta.url || 'https://example.com';
  try {
    const u = new URL(meta.url);
    host = u.hostname;
    const path = u.pathname === '/' ? '' : u.pathname;
    displayUrl = `${u.origin}${path}`;
  } catch {
    // keep fallback
  }

  const googleTitle = meta.title.trim() || meta.ogTitle.trim() || '(Untitled Page)';
  const googleDescription =
    meta.description.trim() || meta.ogDescription.trim() || 'No meta description provided.';

  const socialTitle = meta.ogTitle.trim() || meta.twitterTitle.trim() || meta.title.trim() || '(Untitled)';
  const socialDescription =
    meta.ogDescription.trim() || meta.twitterDescription.trim() || meta.description.trim() || '';
  const socialImage = meta.ogImage.trim() || meta.twitterImage.trim() || '';
  const siteName = meta.ogSiteName.trim() || host;
  const twitterCardType = meta.twitterCard.trim() || (socialImage ? 'summary_large_image' : 'summary');

  const warnings: string[] = [];
  if (!meta.title.trim()) warnings.push('Missing <title> tag');
  else if (meta.title.trim().length > 60) warnings.push(`<title> is ${meta.title.trim().length} chars (Google truncates ~60)`);

  if (!meta.description.trim()) warnings.push('Missing <meta name="description">');
  else if (meta.description.trim().length > 160) warnings.push(`Description is ${meta.description.trim().length} chars (ideal ≤ 160)`);

  if (!meta.ogTitle.trim()) warnings.push('Missing og:title (falling back to <title>)');
  if (!meta.ogImage.trim() && !meta.twitterImage.trim()) warnings.push('Missing og:image / twitter:image for rich cards');
  if (!meta.twitterCard.trim()) warnings.push('Missing twitter:card (recommended: summary_large_image)');

  return {
    host,
    displayUrl,
    googleTitle,
    googleDescription,
    socialTitle,
    socialDescription,
    socialImage,
    siteName,
    twitterCardType,
    warnings,
  };
}

function attrEsc(val: string): string {
  return val.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function generateMetaHtmlSnippet(meta: PageMetaData): string {
  const lines: string[] = [];
  if (meta.title.trim()) lines.push(`<title>${attrEsc(meta.title.trim())}</title>`);
  if (meta.description.trim()) {
    lines.push(`<meta name="description" content="${attrEsc(meta.description.trim())}" />`);
  }
  if (meta.canonical.trim()) {
    lines.push(`<link rel="canonical" href="${attrEsc(meta.canonical.trim())}" />`);
  }
  const ogTitle = meta.ogTitle.trim() || meta.title.trim();
  const ogDesc = meta.ogDescription.trim() || meta.description.trim();
  const ogImage = meta.ogImage.trim() || meta.twitterImage.trim();

  if (ogTitle) lines.push(`<meta property="og:title" content="${attrEsc(ogTitle)}" />`);
  if (ogDesc) lines.push(`<meta property="og:description" content="${attrEsc(ogDesc)}" />`);
  if (ogImage) lines.push(`<meta property="og:image" content="${attrEsc(ogImage)}" />`);
  if (meta.url.trim()) lines.push(`<meta property="og:url" content="${attrEsc(meta.url.trim())}" />`);
  lines.push(`<meta name="twitter:card" content="${attrEsc(meta.twitterCard.trim() || 'summary_large_image')}" />`);
  return lines.join('\n');
}
