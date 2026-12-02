import { ImageResponse } from 'next/og';

export const alt = 'Dead Link Graveyard — find broken links and retrieve archived copies';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

// Palette
const YEW     = '#10201C';
const SLATE   = '#8A9A94';
const BONE    = '#E9E4D4';
const LICHEN  = '#C9C46B';

async function loadFont(): Promise<ArrayBuffer | null> {
  // IM Fell English for the title. If the font host is slow or unreachable the
  // image still renders with the default serif.
  try {
    const r = await fetch(
      'https://fonts.gstatic.com/s/imfellenglish/v14/Ktk1ALSLW8zDe0rthJysWrnLsAz3Fw.ttf',
      { signal: AbortSignal.timeout(5000) },
    );
    return r.ok ? await r.arrayBuffer() : null;
  } catch {
    return null;
  }
}

export default async function Image(): Promise<ImageResponse> {
  const fontData = await loadFont();
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          background: YEW,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        {/* Ground hatching — horizontal lines across the bottom third */}
        {[0, 6, 12, 18, 24, 30, 36].map((offset) => (
          <div
            key={offset}
            style={{
              position: 'absolute',
              bottom: 100 + offset * 3,
              left: 0,
              right: 0,
              height: 1,
              background: '#1c3028',
            }}
          />
        ))}

        {/* Three headstones as inline SVG via img — drawn in JSX absolute blocks */}

        {/* Left stone — shouldered, leans 2° left */}
        <div
          style={{
            position: 'absolute',
            bottom: 112,
            left: 180,
            width: 160,
            height: 240,
            display: 'flex',
            transform: 'rotate(-2deg)',
            transformOrigin: 'bottom center',
          }}
        >
          {/* Shouldered body */}
          <svg width="160" height="240" viewBox="0 0 160 240" xmlns="http://www.w3.org/2000/svg">
            {/* Main body */}
            <rect x="20" y="80" width="120" height="140" fill={SLATE} />
            {/* Left shoulder */}
            <rect x="20" y="60" width="38" height="30" fill={SLATE} />
            {/* Right shoulder */}
            <rect x="102" y="60" width="38" height="30" fill={SLATE} />
            {/* Curved top between shoulders */}
            <ellipse cx="80" cy="62" rx="42" ry="28" fill={SLATE} />
            {/* Hatching on stone face */}
            <line x1="30" y1="100" x2="130" y2="100" stroke="#6a7a74" strokeWidth="1" opacity="0.4"/>
            <line x1="30" y1="115" x2="130" y2="115" stroke="#6a7a74" strokeWidth="1" opacity="0.4"/>
            <line x1="30" y1="130" x2="130" y2="130" stroke="#6a7a74" strokeWidth="1" opacity="0.4"/>
            <line x1="30" y1="145" x2="130" y2="145" stroke="#6a7a74" strokeWidth="1" opacity="0.4"/>
            {/* Lichen spot */}
            <circle cx="68" cy="170" r="6" fill={LICHEN} opacity="0.4"/>
            <circle cx="90" cy="158" r="4" fill={LICHEN} opacity="0.3"/>
          </svg>
        </div>

        {/* Centre stone — tall arched obelisk, straight */}
        <div
          style={{
            position: 'absolute',
            bottom: 112,
            left: 500,
            width: 200,
            height: 310,
            display: 'flex',
          }}
        >
          <svg width="200" height="310" viewBox="0 0 200 310" xmlns="http://www.w3.org/2000/svg">
            {/* Obelisk body — slightly tapered */}
            <polygon points="40,290 160,290 148,60 52,60" fill={SLATE} />
            {/* Arch top */}
            <ellipse cx="100" cy="62" rx="48" ry="36" fill={SLATE} />
            {/* Inner arch cut — a slightly darker tone to suggest carving */}
            <ellipse cx="100" cy="62" rx="34" ry="24" fill="#7a8a84" opacity="0.3"/>
            {/* Vertical centre line — engraving */}
            <line x1="100" y1="90" x2="100" y2="260" stroke="#5a6a64" strokeWidth="1.5" opacity="0.5"/>
            {/* Lichen cluster — older stone, more growth */}
            <circle cx="80" cy="200" r="8"  fill={LICHEN} opacity="0.45"/>
            <circle cx="96" cy="210" r="5"  fill={LICHEN} opacity="0.35"/>
            <circle cx="118" cy="195" r="6" fill={LICHEN} opacity="0.4"/>
            <circle cx="85"  cy="220" r="4" fill={LICHEN} opacity="0.3"/>
          </svg>
        </div>

        {/* Right stone — broken top, leans 1° right */}
        <div
          style={{
            position: 'absolute',
            bottom: 112,
            right: 170,
            width: 150,
            height: 210,
            display: 'flex',
            transform: 'rotate(1deg)',
            transformOrigin: 'bottom center',
          }}
        >
          <svg width="150" height="210" viewBox="0 0 150 210" xmlns="http://www.w3.org/2000/svg">
            {/* Body */}
            <rect x="20" y="70" width="110" height="130" fill={SLATE} />
            {/* Arch top */}
            <path d="M20,70 Q20,10 75,10 Q130,10 130,70 Z" fill={SLATE} />
            {/* Broken crack across top — the stone has no archived copy */}
            <polyline
              points="38,46 58,52 75,44 92,54 112,42"
              fill="none"
              stroke={YEW}
              strokeWidth="4"
              strokeLinecap="round"
            />
            {/* Top shard — detached piece */}
            <path d="M75,10 Q105,10 115,36 L92,32 L75,38 Z" fill="#6a7a74" opacity="0.6"/>
            {/* Hatching */}
            <line x1="30" y1="90"  x2="120" y2="90"  stroke="#6a7a74" strokeWidth="1" opacity="0.35"/>
            <line x1="30" y1="108" x2="120" y2="108" stroke="#6a7a74" strokeWidth="1" opacity="0.35"/>
            <line x1="30" y1="126" x2="120" y2="126" stroke="#6a7a74" strokeWidth="1" opacity="0.35"/>
          </svg>
        </div>

        {/* Ground line */}
        <div
          style={{
            position: 'absolute',
            bottom: 112,
            left: 60,
            right: 60,
            height: 3,
            background: SLATE,
            opacity: 0.6,
          }}
        />

        {/* Title */}
        <div
          style={{
            position: 'absolute',
            top: 180,
            left: 0,
            right: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 0,
          }}
        >
          <span
            style={{
              fontFamily: '"IM Fell English"',
              fontSize: 86,
              fontWeight: 400,
              color: BONE,
              letterSpacing: '0.01em',
              lineHeight: 1.1,
              textAlign: 'center',
            }}
          >
            Dead Link
          </span>
          <span
            style={{
              fontFamily: '"IM Fell English"',
              fontSize: 86,
              fontWeight: 400,
              color: BONE,
              letterSpacing: '0.01em',
              lineHeight: 1.1,
              textAlign: 'center',
            }}
          >
            Graveyard
          </span>
        </div>

        {/* Tagline */}
        <div
          style={{
            position: 'absolute',
            bottom: 50,
            left: 0,
            right: 0,
            display: 'flex',
            justifyContent: 'center',
          }}
        >
          <span
            style={{
              fontFamily: '"IM Fell English"',
              fontSize: 26,
              color: SLATE,
              letterSpacing: '0.02em',
              textAlign: 'center',
            }}
          >
            Find the dead links. Bring them back.
          </span>
        </div>
      </div>
    ),
    {
      ...size,
      fonts: fontData
        ? [
            {
              name: 'IM Fell English',
              data: fontData,
              style: 'normal' as const,
              weight: 400,
            },
          ]
        : [],
    },
  );
}
