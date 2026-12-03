import { siteConfig } from '../../config/site';
import { SitemapItem } from '../../types/api';
import { listBlogs } from '../../lib/backend/blogs';
import { listCaseStudies } from '../../lib/backend/caseStudies';

export class SitemapGenerator {
  /** The CMS-managed URLs on vionsys.com: the index pages plus published blog posts and case studies. */
  static async generateSitemapData(): Promise<SitemapItem[]> {
    const sitemap: SitemapItem[] = [
      { url: `${siteConfig.defaults.orgUrl}`, changefreq: 'daily', priority: 1.0 },
      { url: `${siteConfig.defaults.orgUrl}/blog`, changefreq: 'daily', priority: 0.8 },
      { url: `${siteConfig.defaults.orgUrl}/case-studies`, changefreq: 'daily', priority: 0.8 },
    ];

    const [blogs, caseStudies] = await Promise.all([listBlogs(), listCaseStudies()]);
    for (const blog of blogs.filter((b) => b.status === 'PUBLISHED')) {
      sitemap.push({
        url: `${siteConfig.defaults.orgUrl}/blog/${blog.slug}`,
        lastmod: new Date(blog.updatedAt).toISOString(),
        changefreq: 'weekly',
        priority: 0.6,
      });
    }
    for (const cs of caseStudies.filter((c) => c.status === 'PUBLISHED')) {
      sitemap.push({
        url: `${siteConfig.defaults.orgUrl}/case-studies/${cs.slug}`,
        lastmod: new Date(cs.updatedAt).toISOString(),
        changefreq: 'weekly',
        priority: 0.6,
      });
    }

    return sitemap;
  }
}
