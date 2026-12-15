import { useRef } from 'react';
import { HomeHero, StellarBackdrop } from '@/components/cosmic/StellarSequence';
import { CommunitySection, EventsSection, ExploreSection, FeaturedSection, GallerySection, NewsSection, OpportunitiesSection } from '@/components/home/Sections';
import { useSiteSettings } from '@/contexts/SettingsContext';
import { useDocumentTitle } from '@/hooks/dom';

export default function Home() {
  useDocumentTitle('Explore os mistérios do Universo');
  const track = useRef<HTMLDivElement>(null);
  // sections of pages switched off by the superadmin disappear from the home page
  const { sectionOn } = useSiteSettings();
  return (
    <>
      <div ref={track} className="relative z-10">
        <HomeHero />
        {sectionOn('articles') && <FeaturedSection />}
        <ExploreSection />
        {sectionOn('news') && <NewsSection />}
        {sectionOn('events') && <EventsSection />}
        {sectionOn('opportunities') && <OpportunitiesSection />}
        <GallerySection />
        <CommunitySection />
      </div>
      {/* The star's life cycle plays behind the page (fixed, z-0) as you scroll */}
      <StellarBackdrop track={track} />
    </>
  );
}
