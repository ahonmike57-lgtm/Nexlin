/**
 * Auto-Generated Schema Markup (JSON-LD)
 * Structures search engine data for LocalBusiness and Article types, escaped for HTML <script> tags.
 */

function serializeSafeJsonLd(value: unknown): string {
  return JSON.stringify(value, null, 2)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
}

export interface SchemaLocalBusiness {
  name: string
  url: string
  telephone?: string
  address?: {
    streetAddress?: string
    addressLocality?: string
    addressRegion?: string
    postalCode?: string
  }
}

export function generateLocalBusinessSchema(biz: SchemaLocalBusiness): string {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "LocalBusiness",
    name: biz.name,
    url: biz.url,
    telephone: biz.telephone,
    address: biz.address
      ? {
          "@type": "PostalAddress",
          ...biz.address,
        }
      : undefined,
  }

  return serializeSafeJsonLd(jsonLd)
}

export function generateArticleSchema(article: {
  title: string
  description: string
  url: string
  author: string
  datePublished: string
}): string {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: article.title,
    description: article.description,
    mainEntityOfPage: article.url,
    author: {
      "@type": "Person",
      name: article.author,
    },
    datePublished: article.datePublished,
  }

  return serializeSafeJsonLd(jsonLd)
}
