"use client";
import { usePathname } from 'next/navigation';
import Footer from "@/components/Footer";
import MobileBottomNav from "@/components/MobileBottomNav";
import WhatsAppButton from "@/components/WhatsAppButton";
import SkinoraWidget from "@/components/SkinoraWidget";
import OrpitaSalesAgent from "@/components/OrpitaSalesAgent";

export default function LayoutChrome({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || '';
  const isAdmin = pathname.startsWith('/admin');
  const isCheckout = pathname === '/checkout';

  if (isAdmin) {
    return (
      <>
        {children}
        <SkinoraWidget />
        <OrpitaSalesAgent />
      </>
    );
  }

  return (
    <>
      <div className="jt-content-area">{children}</div>
      <Footer />
      {!isCheckout && <WhatsAppButton />}
      {!isCheckout && <SkinoraWidget />}
      <OrpitaSalesAgent />
      <MobileBottomNav />
    </>
  );
}
