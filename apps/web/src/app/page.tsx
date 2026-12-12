import { CallToAction } from '@/components/site/call-to-action';
import { Features } from '@/components/site/features';
import { Footer } from '@/components/site/footer';
import { Hero } from '@/components/site/hero';
import { HowItWorks } from '@/components/site/how-it-works';
import { Navbar } from '@/components/site/navbar';
import { Stats } from '@/components/site/stats';

export default function Home() {
  return (
    <>
      <Navbar />
      <main>
        <Hero />
        <Stats />
        <Features />
        <HowItWorks />
        <CallToAction />
      </main>
      <Footer />
    </>
  );
}
