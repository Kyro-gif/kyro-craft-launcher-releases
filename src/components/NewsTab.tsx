import { useEffect, useState } from 'react';
import { ExternalLink, X, ZoomIn } from 'lucide-react';
import type { ThemeSpec } from '../types/launcher';
import { openExternalUrlBridge } from '../utils/tauriBridge';

interface NewsItem {
  id: string;
  title: string;
  category: string;
  date: string;
  summary: string;
  image?: string;
  link?: string;
}

const NEWS_ITEMS: NewsItem[] = [
  {
    id: 'kyro-launcher-test-model',
    title: 'Kyro Launcher Test Model — Beta Phase Active Testing',
    category: 'Announcement',
    date: '2026-11-29',
    summary: 'Project Status: Beta Phase Active Testing. This is our test model. We need your help and feedback. It will be completely fine very soon!',
    image: '/news-test-model.jpg',
  },
];

function formatNewsDate(date: string): string {
  const parsedDate = new Date(`${date}T12:00:00`);
  if (Number.isNaN(parsedDate.getTime())) return date;
  return parsedDate.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function NewsTab({ theme }: { theme: ThemeSpec }) {
  const [selectedPost, setSelectedPost] = useState<NewsItem | null>(null);
  const [zoomedImage, setZoomedImage] = useState<{ src: string; alt: string } | null>(null);

  useEffect(() => {
    if (!selectedPost && !zoomedImage) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (zoomedImage) setZoomedImage(null);
      else setSelectedPost(null);
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedPost, zoomedImage]);

  return (
    <section className="flex-1 min-h-0 overflow-y-auto overscroll-contain border border-[#262b36] bg-[#0f1115] px-4">
      <header className="border-b py-3" style={{ borderColor: '#262b36' }}>
        <h2 className="text-sm font-bold text-white">News &amp; updates</h2>
      </header>
      <div className="divide-y" style={{ borderColor: '#262b36' }}>
        {NEWS_ITEMS.map((item) => (
          <article key={item.id}>
            <button
              type="button"
              onClick={() => setSelectedPost(item)}
              className="grid w-full grid-cols-[5.5rem_minmax(0,1fr)_auto] items-center gap-3 py-3 text-left transition-colors hover:bg-[#161920] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px]"
              style={{ outlineColor: theme.accent }}
              aria-label={`Read ${item.title}`}
            >
              <span className="truncate text-[10px] font-bold uppercase tracking-wide" style={{ color: theme.accent }}>
                {item.category}
              </span>
              <span className="line-clamp-2 min-w-0 text-sm font-semibold leading-5 text-white">
                {item.title}
              </span>
              <time className="whitespace-nowrap text-right font-code text-[10px] text-[#a5a8b0]" dateTime={item.date}>
                {formatNewsDate(item.date)}
              </time>
            </button>
          </article>
        ))}
      </div>

      {selectedPost && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setSelectedPost(null);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="news-post-title"
            className="relative max-h-[calc(100vh-2rem)] w-full max-w-3xl overflow-y-auto overscroll-contain border border-[#262b36] p-5"
            style={{ background: '#0f1115' }}
          >
            <button
              type="button"
              onClick={() => setSelectedPost(null)}
              className="absolute right-3 top-3 inline-flex h-9 w-9 items-center justify-center"
              style={{ background: '#161920', color: '#ffffff' }}
              aria-label="Close news post"
            >
              <X size={18} />
            </button>
            <div className="mb-3 flex flex-wrap items-center gap-2 pr-12 text-[10px]">
              <span className="font-bold uppercase tracking-wide" style={{ color: theme.accent }}>
                {selectedPost.category}
              </span>
              <time className="font-code" style={{ color: theme.dim }} dateTime={selectedPost.date}>
                {formatNewsDate(selectedPost.date)}
              </time>
            </div>
            <h2 id="news-post-title" className="pr-12 text-xl font-bold text-white">
              {selectedPost.title}
            </h2>
            {selectedPost.image && (
              <button
                type="button"
                onClick={() => setZoomedImage({ src: selectedPost.image!, alt: selectedPost.title })}
                className="mt-4 block w-full border-y border-[#262b36] py-3 text-left"
                aria-label={`Zoom image for ${selectedPost.title}`}
              >
                <img
                  src={selectedPost.image}
                  alt={selectedPost.title}
                  className="max-h-[55vh] w-full object-contain"
                  onError={(event) => { event.currentTarget.style.display = 'none'; }}
                />
                <span className="mt-2 inline-flex items-center gap-1.5 text-[11px]" style={{ color: theme.dim }}>
                  <ZoomIn size={13} /> View full image
                </span>
              </button>
            )}
            <p className="mt-4 whitespace-pre-wrap text-sm leading-relaxed" style={{ color: theme.dim }}>
              {selectedPost.summary}
            </p>
            {selectedPost.link && (
              <button
                type="button"
                onClick={() => void openExternalUrlBridge(selectedPost.link!)}
                className="mt-5 inline-flex h-9 items-center gap-1.5 border border-[#262b36] px-3 text-xs font-bold"
                style={{ background: '#161920', color: theme.accent }}
              >
                <ExternalLink size={14} /> Open link
              </button>
            )}
          </section>
        </div>
      )}

      {zoomedImage && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/90 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setZoomedImage(null);
          }}
        >
          <button
            type="button"
            onClick={() => setZoomedImage(null)}
            className="absolute right-4 top-4 z-10 inline-flex h-10 w-10 items-center justify-center rounded-full"
            style={{ background: theme.panel2, color: '#ffffff' }}
            aria-label="Close image viewer"
          >
            <X size={20} />
          </button>
          <img
            src={zoomedImage.src}
            alt={zoomedImage.alt}
            className="max-h-[calc(100vh-2rem)] max-w-full object-contain"
          />
        </div>
      )}
    </section>
  );
}
