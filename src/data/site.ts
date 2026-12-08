export const SITE = {
  name: 'AffordZip',
  url: 'https://affordzip.com',
  tagline: 'Find where your income can buy a home',
  description:
    'Enter your income, debts and down payment to see which ZIP codes you can afford to buy in. Free, no sign-up, built on public Census and FHFA data.',
  contactEmail: 'contact@affordzip.com',
  themeColor: '#1d4ed8',
  disclaimer: 'Estimates only, not financial, lending or legal advice.',
  ogImage: '/og-image.png',
  // Must match the line in public/ads.txt.
  adsensePublisherId: 'ca-pub-2191352434007017',
} as const

export const FOOTER_LINKS = [
  { href: '/#guide', label: 'Guide' },
  { href: '/metro', label: 'Metro guides' },
  { href: '/methodology', label: 'Methodology' },
  { href: '/sources', label: 'Sources' },
  { href: '/glossary', label: 'Glossary' },
  { href: '/about', label: 'About' },
  { href: '/privacy', label: 'Privacy' },
  { href: '/terms', label: 'Terms' },
] as const
