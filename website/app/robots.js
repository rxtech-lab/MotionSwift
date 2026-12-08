import {siteURL} from '@/lib/i18n/seo.mjs';

export default function robots() {
  return {rules:{userAgent:'*', allow:'/'}, sitemap:`${siteURL}/sitemap.xml`};
}
