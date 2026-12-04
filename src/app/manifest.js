export default function manifest() {
  return {
    name: 'Anthropic Workspace',
    short_name: 'Anthropic',
    description: 'Workspace AI untuk chat, dokumen, data, dan pemrograman.',
    start_url: '/',
    display: 'standalone',
    background_color: '#faf9f6',
    theme_color: '#d97757',
    icons: [
      {
        src: '/icon',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any maskable',
      },
      {
        src: '/apple-icon',
        sizes: '180x180',
        type: 'image/png',
      },
    ],
  };
}

