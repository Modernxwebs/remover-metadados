// @ts-check
import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';
import sitemap from '@astrojs/sitemap';

const translatedPairs = [
  ['/ver-metadados/', '/en/metadata-viewer/'],
  ['/sobre/', '/en/about/'],
  ['/contato/', '/en/contact/'],
  ['/privacidade/', '/en/privacy/'],
  ['/termos/', '/en/terms/'],
  ['/verificacao/', '/en/verification/'],
  ['/blog/como-ver-metadados-de-um-pdf/', '/en/blog/how-to-view-pdf-metadata/'],
  ['/blog/como-ver-metadados-de-uma-foto/', '/en/blog/how-to-view-photo-metadata/'],
  ['/blog/o-que-sao-metadados-exif-guia-completo/', '/en/blog/what-is-exif-metadata-complete-guide/'],
  ['/blog/remover-metadados-fotos-em-lote/', '/en/blog/batch-remove-photo-metadata/'],
  ['/blog/metadados-em-pdf-riscos-e-como-remover/', '/en/blog/pdf-metadata-risks-and-how-to-remove/'],
  ['/blog/remover-metadados-clipes-gta-6/', '/en/blog/remove-video-metadata-gta-6-clips/'],
  ['/blog/whatsapp-telegram-enviar-como-documento-perigo-metadados/', '/en/blog/whatsapp-telegram-send-as-document-metadata-risk/'],
];

const alternateLinksByUrl = new Map();
for (const [ptPath, enPath] of translatedPairs) {
  const ptUrl = `https://remover-metadados.com${ptPath}`;
  const enUrl = `https://remover-metadados.com${enPath}`;
  const links = [
    { lang: 'pt-BR', url: ptUrl },
    { lang: 'en', url: enUrl },
  ];
  alternateLinksByUrl.set(ptUrl, links);
  alternateLinksByUrl.set(enUrl, links);
}

// https://astro.build/config
export default defineConfig({
  site: 'https://remover-metadados.com',
  redirects: {
    '/remover-metadados-de-video/': '/guias/remover-metadados-de-video/',
    '/visualizador-de-metadados/': '/ver-metadados/',
    '/en/view-metadata/': '/en/metadata-viewer/',
  },
  vite: {
    plugins: [tailwindcss()]
  },
  integrations: [
    sitemap({
      i18n: {
        defaultLocale: 'pt-BR',
        locales: {
          'pt-BR': 'pt-BR',
          'en': 'en',
        },
      },
      serialize(item) {
        const extraLinks = alternateLinksByUrl.get(item.url);
        if (extraLinks) {
          item.links = extraLinks;
        }
        return item;
      },
      changefreq: 'weekly',
      priority: 0.7,
    }),
  ],
  i18n: {
    defaultLocale: 'pt-BR',
    locales: ['pt-BR', 'en'],
    routing: {
      prefixDefaultLocale: false,
      redirectToDefaultLocale: false,
    },
  },
});
