import type { CSSProperties } from 'react';

const FACE_PIXELS = [
  'hhhhhhhh',
  'hhhhhhhh',
  'hssssssh',
  'swbsswbs',
  'ssssssss',
  'sssnnsss',
  'ssmmmmss',
  'ssmssmss',
];

const FACE_COLORS: Record<string, string> = {
  h: '#4a2c17',
  s: '#d9a066',
  w: '#ffffff',
  b: '#3a54c9',
  n: '#b57a45',
  m: '#7a3b25',
};

const BRAND_PIXELS = [
  'gGgggGgg',
  'gggGgggg',
  'GgggggGg',
  'dddddddd',
  'dDdddDdd',
  'dddDdddd',
  'dddddddD',
  'dDdddddd',
];

const BRAND_COLORS: Record<string, string> = {
  g: '#62c04a',
  G: '#8de06f',
  d: '#8b5a35',
  D: '#6e4325',
};

function PixelGrid({
  pixels,
  colors,
  className,
  style,
}: {
  pixels: string[];
  colors: Record<string, string>;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <svg
      viewBox="0 0 8 8"
      shapeRendering="crispEdges"
      aria-hidden="true"
      className={className}
      style={style}
    >
      {pixels.flatMap((row, y) => [...row].map((pixel, x) => (
        <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill={colors[pixel]} />
      )))}
    </svg>
  );
}

export function PixelBrandMark({ className }: { className?: string }) {
  return <PixelGrid pixels={BRAND_PIXELS} colors={BRAND_COLORS} className={className} />;
}

export function PixelPlayerFace({ className }: { className?: string }) {
  return <PixelGrid pixels={FACE_PIXELS} colors={FACE_COLORS} className={className} />;
}
