import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";

/** PublicLayout: шапка 60 px, контент, футер. */
export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Header />
      <main id="content" className="flex-1">
        {children}
      </main>
      <Footer />
    </>
  );
}
