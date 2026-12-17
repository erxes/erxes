import { useEffect, useState, type ReactElement } from 'react';
import { IconArrowLeft, IconArrowRight, IconPlayerPause, IconPlayerPlay } from '@tabler/icons-react';
import { Button } from 'erxes-ui/components/button';
import { brandPath, brands } from './catalog';
import { ActionLink, Photo } from './ui';

const presentations = [
  { id: 8251, headline: 'Ургамлын өнгө.\nҮсний арчилгаа.', label: 'BOTANICAL HAIR CARE' },
  { id: 8252, headline: 'Жижигхэн өдөр.\nТом инээмсэглэл.', label: 'EVERYDAY KIDS CARE' },
  { id: 8255, headline: 'Гэр бүлийн\nөдөр тутмын арчилгаа.', label: 'CLEAN EVERYDAY CARE' },
].flatMap((item) => {
  const brand = brands.find(({ id }) => id === item.id);
  return brand ? [{ ...item, brand }] : [];
});

export function BrandHero(): ReactElement | null {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [hovering, setHovering] = useState(false);
  const [focused, setFocused] = useState(false);
  const [reduced, setReduced] = useState(false);
  const current = presentations[index];
  useEffect((): (() => void) => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = (): void => setReduced(preference.matches);
    sync();
    preference.addEventListener('change', sync);
    return () => preference.removeEventListener('change', sync);
  }, []);
  useEffect((): (() => void) | undefined => {
    if (paused || hovering || focused || reduced || presentations.length < 2) return;
    const timer = window.setInterval(() => setIndex((value) => (value + 1) % presentations.length), 7000);
    return () => window.clearInterval(timer);
  }, [paused, hovering, focused, reduced]);
  useEffect(() => {
    for (const { brand } of presentations.slice(1)) {
      if (!brand.image) continue;
      const image = new Image();
      image.src = brand.image;
    }
  }, []);

  function select(index: number): void {
    setPaused(true);
    setIndex((index + presentations.length) % presentations.length);
  }

  if (!current) return null;
  const { brand, headline, label } = current;
  return <section className={`brand-hero hero-${brand.tone}`} aria-label="MonCream брэндүүд" aria-roledescription="слайд"
    onMouseEnter={() => setHovering(true)} onMouseLeave={() => setHovering(false)}
    onFocus={() => setFocused(true)} onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
    }}>
    <div className="wrap">
      <div className="hero-slide" key={brand.id} aria-live={paused ? 'polite' : 'off'}>
        <div className="hero-copy">
          <p className="eyebrow"><span /> {label}</p>
          <p className="hero-brand">{brand.short}</p>
          <h1>{headline}</h1>
          <p className="hero-detail">{brand.description}</p>
          <ActionLink href={brandPath(brand.slug)} tone={brand.tone === 'botanical' ? 'ivory' : 'solid'}>Бүтээгдэхүүн үзэх <IconArrowRight size={17} /></ActionLink>
        </div>
        <div className="hero-art"><Photo url={brand.image} alt={brand.title} large eager /></div>
      </div>
      <div className="hero-controls">
        <div className="hero-indicators" aria-label="Брэнд сонгох">
          {presentations.map(({ brand }, position) => <Button type="button" className="hero-indicator" variant="ghost" key={brand.id} aria-pressed={position === index}
            onClick={() => select(position)}>{brand.short}</Button>)}
        </div>
        <div className="hero-arrows">
          <Button type="button" variant="ghost" className="icon-btn" aria-label="Өмнөх брэнд" onClick={() => select(index - 1)}><IconArrowLeft size={20} /></Button>
          {!reduced && <Button type="button" variant="ghost" className="icon-btn" aria-label={paused ? 'Автомат сэлгэлт эхлүүлэх' : 'Автомат сэлгэлтийг түр зогсоох'}
            onClick={() => setPaused((value) => !value)}>{paused ? <IconPlayerPlay size={17} /> : <IconPlayerPause size={17} />}</Button>}
          <Button type="button" variant="ghost" className="icon-btn" aria-label="Дараагийн брэнд" onClick={() => select(index + 1)}><IconArrowRight size={20} /></Button>
        </div>
      </div>
    </div>
  </section>;
}