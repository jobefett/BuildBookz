import { DOCUMENT, Injectable, REQUEST_CONTEXT, inject } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import {
  type ActivatedRouteSnapshot,
  type RouterStateSnapshot,
  TitleStrategy,
} from '@angular/router';

import { APP_LANGS, type AppLang, DEFAULT_LANG, injectLang, langPath } from '../i18n/locale';
import { isAppRequestContext } from '../supabase/request-context';

export const SITE_NAME = 'BuildBookz';

export const DEFAULT_DESCRIPTION = $localize`:@@meta.default:BuildBookz: police čitalaca na jednom mestu. Vodi svoju zbirku knjiga, oceni ih i pronađi ko još ima knjigu koju tražiš.`;

/** What a page tells search engines and link previews about itself. */
export interface PageMeta {
  title: string;
  description: string;
  /** An absolute https image for link previews; the site's own image when missing. */
  image?: string | null;
  type?: 'website' | 'book' | 'profile';
  /** Pages for one reader (sign-in, own library, search results) stay out of search engines. */
  noindex?: boolean;
}

/** Route data read by {@link SeoTitleStrategy}. */
export interface SeoRouteData {
  description?: string;
  noindex?: boolean;
}

const OG_LOCALE: Record<AppLang, string> = { sr: 'sr_RS', en: 'en_US' };

/** The path of a router URL without query, fragment and trailing slash; "/" for the home page. */
export function pathOf(url: string): string {
  return url.split(/[?#]/)[0].replace(/\/+$/, '') || '/';
}

/**
 * The page's link-preview, canonical and language tags. The router sets them on every
 * navigation from route data ({@link SeoTitleStrategy}); pages with their own content (a
 * book, a profile) call {@link Seo.set} again once it has loaded. The server renders them, so
 * crawlers and link previews see them without running scripts.
 */
@Injectable({ providedIn: 'root' })
export class Seo {
  private readonly meta = inject(Meta);
  private readonly title = inject(Title);
  private readonly document = inject(DOCUMENT);
  private readonly lang = injectLang();
  /** On the server the origin comes from server.ts (see AppRequestContext.origin). */
  private readonly origin = siteOrigin(
    inject(REQUEST_CONTEXT, { optional: true }),
    this.document.location?.origin ?? '',
  );
  private path = '';

  /** Called by the router with the new URL; later calls to `set` keep that path. */
  navigated(url: string, page: PageMeta): void {
    this.path = pathOf(url);
    this.set(page);
  }

  set(page: PageMeta): void {
    const origin = this.origin;
    const url = (lang: AppLang) => `${origin}${langPath(lang)}${this.path}`;
    const image = page.image?.startsWith('https://')
      ? page.image
      : `${origin}${langPath(this.lang)}/og.jpg`;
    const ownImage = !page.image?.startsWith('https://');

    this.title.setTitle(page.title);
    this.tag('name', 'description', page.description);
    this.tag('name', 'robots', page.noindex ? 'noindex' : null);
    this.tag('property', 'og:site_name', SITE_NAME);
    this.tag('property', 'og:type', page.type === 'book' ? 'book' : (page.type ?? 'website'));
    this.tag('property', 'og:title', page.title);
    this.tag('property', 'og:description', page.description);
    this.tag('property', 'og:url', url(this.lang));
    this.tag('property', 'og:image', image);
    this.tag('property', 'og:image:width', ownImage ? '1200' : null);
    this.tag('property', 'og:image:height', ownImage ? '630' : null);
    this.tag('property', 'og:locale', OG_LOCALE[this.lang]);
    this.tag('property', 'og:locale:alternate', OG_LOCALE[this.lang === 'sr' ? 'en' : 'sr']);
    this.tag('name', 'twitter:card', ownImage ? 'summary_large_image' : 'summary');

    this.link('canonical', null, page.noindex ? null : url(this.lang));
    for (const lang of APP_LANGS) {
      this.link('alternate', lang, page.noindex ? null : url(lang));
    }
    this.link('alternate', 'x-default', page.noindex ? null : url(DEFAULT_LANG));
  }

  private tag(attr: 'name' | 'property', key: string, content: string | null): void {
    const selector = `${attr}="${key}"`;
    if (content === null) this.meta.removeTag(selector);
    else this.meta.updateTag({ [attr]: key, content }, selector);
  }

  private link(rel: string, hreflang: string | null, href: string | null): void {
    const head = this.document.head;
    const selector = hreflang
      ? `link[rel="${rel}"][hreflang="${hreflang}"]`
      : `link[rel="${rel}"]:not([hreflang])`;
    let element = head.querySelector<HTMLLinkElement>(selector);
    if (href === null) {
      element?.remove();
      return;
    }
    if (!element) {
      element = this.document.createElement('link');
      element.setAttribute('rel', rel);
      if (hreflang) element.setAttribute('hreflang', hreflang);
      head.appendChild(element);
    }
    element.setAttribute('href', href);
  }
}

/** The server's origin for this request when it gave one, otherwise the page's own. */
export function siteOrigin(context: unknown, fallback: string): string {
  return isAppRequestContext(context) && context.origin ? context.origin : fallback;
}

/**
 * Sets the title and the meta tags of every page from its route: `title` plus
 * `data.description` and `data.noindex` of the deepest route that has them.
 */
@Injectable()
export class SeoTitleStrategy extends TitleStrategy {
  private readonly seo = inject(Seo);

  override updateTitle(snapshot: RouterStateSnapshot): void {
    const data: SeoRouteData = {};
    let route: ActivatedRouteSnapshot | null = snapshot.root;
    while (route) {
      Object.assign(data, pick(route.data as SeoRouteData));
      route = route.firstChild;
    }
    this.seo.navigated(snapshot.url, {
      title: this.buildTitle(snapshot) ?? SITE_NAME,
      description: data.description ?? DEFAULT_DESCRIPTION,
      noindex: data.noindex ?? false,
    });
  }
}

function pick(data: SeoRouteData): SeoRouteData {
  const picked: SeoRouteData = {};
  if (data.description !== undefined) picked.description = data.description;
  if (data.noindex !== undefined) picked.noindex = data.noindex;
  return picked;
}
