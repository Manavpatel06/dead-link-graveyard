import type { Metadata } from 'next';
import { IM_Fell_English, Atkinson_Hyperlegible } from 'next/font/google';
import './globals.css';

// IM Fell English — inscription face for the title, epitaph, stone names
const imFell = IM_Fell_English({
  subsets: ['latin'],
  style: ['normal', 'italic'],
  variable: '--font-imfell',
  display: 'swap',
  weight: '400',
});

// Atkinson Hyperlegible — everything a person reads or operates
const atkinson = Atkinson_Hyperlegible({
  subsets: ['latin'],
  variable: '--font-atkinson',
  display: 'swap',
  weight: ['400', '700'],
});

const DESCRIPTION =
  'Find the dead links in any page or document and bring them back from the Wayback Machine.';

export const metadata: Metadata = {
  title: 'Dead Link Graveyard',
  description: DESCRIPTION,
  openGraph: {
    title: 'Dead Link Graveyard',
    description: DESCRIPTION,
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Dead Link Graveyard',
    description: DESCRIPTION,
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${imFell.variable} ${atkinson.variable}`}>
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </head>
      <body>{children}</body>
    </html>
  );
}
