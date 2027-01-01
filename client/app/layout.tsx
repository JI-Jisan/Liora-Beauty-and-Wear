import type { Metadata } from "next";
import { Playfair_Display, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import Footer from "@/components/Footer";
import MobileBottomNav from "@/components/MobileBottomNav";
import { CartProvider } from "@/context/CartContext";

const playfair = Playfair_Display({
  subsets: ["latin"],
  variable: "--font-playfair",
  display: "swap",
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-jakarta",
  display: "swap",
});

const siteUrl = "https://www.liorabeautyandwear.com";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "LIORA Beauty & Wear | Authentic Cosmetics & Skincare in Bangladesh",
    template: "%s | LIORA Beauty & Wear",
  },
  description:
    "Shop 100% authentic cosmetics, luxury perfumes, skincare, and trendy fashion wear at best price in Bangladesh. Fast Cash on Delivery nationwide.",
  keywords: [
    "cosmetics price in bangladesh",
    "authentic skincare bd",
    "makeup price in bangladesh",
    "the face shop price in bangladesh",
    "korean skincare bangladesh",
    "liora beauty and wear",
  ],
  openGraph: {
    title: "LIORA Beauty & Wear | Authentic Cosmetics & Skincare in Bangladesh",
    description:
      "Shop 100% authentic cosmetics, luxury perfumes, skincare, and trendy fashion wear at best price in Bangladesh.",
    url: siteUrl,
    siteName: "LIORA Beauty & Wear",
    locale: "en_US",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "LIORA Beauty & Wear",
    description: "Authentic Cosmetics, Skincare & Luxury Wear in Bangladesh",
  },
  icons: {
    icon: [
      { url: "/favicon.ico" },
      { url: "/icon.svg", type: "image/svg+xml" },
    ],
    apple: "/apple-icon.png",
  },
  verification: {
    google: "llyiJThwVTT8mmTN2qLuQAAcb5lO_9ejDLjHOGx8vN0",
  },
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
};

import LayoutChrome from "@/components/LayoutChrome";
import { AuthProvider } from "@/components/AuthProvider";
import { Analytics } from "@vercel/analytics/next";
import Script from "next/script";

import { CampusProvider } from "@/context/CampusContext";

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const storeSchema = {
    "@context": "https://schema.org",
    "@type": "OnlineStore",
    name: "LIORA Beauty & Wear",
    url: siteUrl,
    logo: `${siteUrl}/icon.svg`,
    description:
      "Shop 100% authentic cosmetics, luxury perfumes, skincare, and trendy fashion wear in Bangladesh.",
    foundingDate: "2026",
    founder: {
      "@type": "Person",
      "@id": `${siteUrl}/about-us/jahidul-islam-jisan#person`,
      name: "Jahidul Islam Jisan",
      alternateName: ["Jisan", "Md Jahidul Islam Jisan"],
      jobTitle: "CEO & Managing Director",
      url: `${siteUrl}/about-us/jahidul-islam-jisan`,
      sameAs: ["https://www.facebook.com/share/19YizuGAnM/"],
    },
    sameAs: ["https://www.facebook.com/share/19YizuGAnM/"],
    address: {
      "@type": "PostalAddress",
      addressLocality: "Dhaka",
      addressCountry: "BD",
    },
    potentialAction: {
      "@type": "SearchAction",
      target: `${siteUrl}/products?search={search_term_string}`,
      "query-input": "required name=search_term_string",
    },
  };

  return (
    <html lang="en">
      <head>
        <meta name="google-site-verification" content="llyiJThwVTT8mmTN2qLuQAAcb5lO_9ejDLjHOGx8vN0" />
        <script
          dangerouslySetInnerHTML={{
            __html: `try{localStorage.setItem('nl-hud:public:v1','hidden');localStorage.setItem('nl-hud:owner-private:v1','hidden');}catch(e){}`,
          }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(storeSchema) }}
        />
        <Script id="microsoft-clarity" strategy="afterInteractive">
          {`
            (function(c,l,a,r,i,t,y){
                c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};
                t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;
                y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);
            })(window, document, "clarity", "script", "ze5pv72b6t");
          `}
        </Script>
      </head>
      <body className={`${plusJakarta.variable} ${playfair.variable} antialiased`}>
        <AuthProvider>
          <CampusProvider>
            <CartProvider>
              <div className="jt-root-wrapper">
                <LayoutChrome>{children}</LayoutChrome>
              </div>
              <div id="nl-badge-frame" style={{ display: "none" }} aria-hidden="true" />
              <div id="nl-hud-frame" style={{ display: "none" }} aria-hidden="true" />
            </CartProvider>
          </CampusProvider>
        </AuthProvider>
        <Analytics />
      </body>
    </html>
  );
}
