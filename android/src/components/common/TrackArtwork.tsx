import React, { useState, useEffect } from 'react';
import { getOptimizedArtworkUrl, generateAuraPlaceholder } from '../../utils/artworkHelper';

interface TrackArtworkProps {
  artworkUrl?: string | null;
  title?: string;
  artist?: string;
  accentColor?: string;
  className?: string;
  alt?: string;
}

// Global in-memory set of verified successfully loaded artwork URLs
const loadedArtworkCache = new Set<string>();

export const TrackArtwork: React.FC<TrackArtworkProps> = ({
  artworkUrl,
  title = 'Track',
  artist = 'Artist',
  accentColor = '#00f2fe',
  className = 'w-full h-full object-cover',
  alt,
}) => {
  const optimizedUrl = getOptimizedArtworkUrl(artworkUrl);
  const isPrecached = optimizedUrl ? loadedArtworkCache.has(optimizedUrl) : false;

  const [hasError, setHasError] = useState(false);
  const [isLoaded, setIsLoaded] = useState(isPrecached);

  useEffect(() => {
    if (!optimizedUrl) {
      setHasError(true);
      setIsLoaded(true);
      return;
    }

    if (loadedArtworkCache.has(optimizedUrl)) {
      setHasError(false);
      setIsLoaded(true);
      return;
    }

    setHasError(false);
    setIsLoaded(false);

    // Pre-decode image asynchronously
    const img = new Image();
    img.src = optimizedUrl;
    img.onload = () => {
      loadedArtworkCache.add(optimizedUrl);
      setIsLoaded(true);
      setHasError(false);
    };
    img.onerror = () => {
      setHasError(true);
      setIsLoaded(true);
    };
  }, [optimizedUrl]);

  const placeholderSvg = generateAuraPlaceholder(title, artist, accentColor);

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#121318] select-none">
      {/* 1. Instant Dark Aesthetic Vector Fallback (Zero Flash) */}
      <img
        src={placeholderSvg}
        alt=""
        aria-hidden="true"
        className="absolute inset-0 w-full h-full object-cover pointer-events-none select-none"
      />

      {/* 2. Real High-Resolution Artwork (Smooth Cross-fade over placeholder) */}
      {optimizedUrl && !hasError && (
        <img
          src={optimizedUrl}
          alt={alt || `${title} cover`}
          className={`${className} absolute inset-0 transition-opacity duration-300 ${
            isLoaded ? 'opacity-100' : 'opacity-0'
          }`}
          onLoad={() => {
            loadedArtworkCache.add(optimizedUrl);
            setIsLoaded(true);
          }}
          onError={() => {
            setHasError(true);
            setIsLoaded(true);
          }}
          decoding="async"
        />
      )}
    </div>
  );
};
