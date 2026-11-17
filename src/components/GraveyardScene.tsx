import styles from './GraveyardScene.module.css';

/**
 * Purely decorative background: dusk sky, moon, silhouetted fence and bare
 * tree drawn in inline SVG. No images, no network requests.
 * aria-hidden so screen readers skip it entirely.
 */
export default function GraveyardScene() {
  return (
    <div className={styles.scene} aria-hidden="true">
      <div className={styles.sky} />
      <div className={styles.moon} />

      {/* Ground mist */}
      <div className={styles.mist} />

      {/* Silhouettes: fence + bare tree in inline SVG */}
      <svg
        className={styles.sceneSvg}
        viewBox="0 0 1440 220"
        preserveAspectRatio="xMidYMax meet"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        {/* Ground fill */}
        <rect x="0" y="180" width="1440" height="40" fill="#06060f" />

        {/* Fence — left section */}
        <g fill="#0f0f1e" stroke="#2a2a4a" strokeWidth="1.2">
          {/* Horizontal rails */}
          <rect x="0" y="145" width="420" height="6" />
          <rect x="0" y="165" width="420" height="6" />
          {/* Pickets */}
          {Array.from({ length: 22 }, (_, i) => (
            <rect
              key={`lp-${i}`}
              x={i * 19 + 2}
              y="128"
              width="8"
              height="52"
              rx="1"
            />
          ))}
          {/* Pointy tops */}
          {Array.from({ length: 22 }, (_, i) => (
            <polygon
              key={`lt-${i}`}
              points={`${i * 19 + 6},120 ${i * 19 + 2},128 ${i * 19 + 10},128`}
            />
          ))}
        </g>

        {/* Fence — right section */}
        <g fill="#0f0f1e" stroke="#2a2a4a" strokeWidth="1.2">
          <rect x="1020" y="145" width="420" height="6" />
          <rect x="1020" y="165" width="420" height="6" />
          {Array.from({ length: 22 }, (_, i) => (
            <rect
              key={`rp-${i}`}
              x={1022 + i * 19}
              y="128"
              width="8"
              height="52"
              rx="1"
            />
          ))}
          {Array.from({ length: 22 }, (_, i) => (
            <polygon
              key={`rt-${i}`}
              points={`${1026 + i * 19},120 ${1022 + i * 19},128 ${1030 + i * 19},128`}
            />
          ))}
        </g>

        {/* Bare tree — left of centre */}
        <g fill="#08080f">
          {/* Trunk */}
          <rect x="260" y="40" width="12" height="140" rx="4" />
          {/* Main branches */}
          <line x1="266" y1="80" x2="220" y2="40" stroke="#08080f" strokeWidth="6" strokeLinecap="round" />
          <line x1="266" y1="90" x2="310" y2="50" stroke="#08080f" strokeWidth="5" strokeLinecap="round" />
          <line x1="266" y1="105" x2="230" y2="75" stroke="#08080f" strokeWidth="4" strokeLinecap="round" />
          <line x1="266" y1="115" x2="300" y2="90" stroke="#08080f" strokeWidth="3.5" strokeLinecap="round" />
          {/* Sub-branches */}
          <line x1="220" y1="40" x2="200" y2="22" stroke="#08080f" strokeWidth="3" strokeLinecap="round" />
          <line x1="220" y1="40" x2="238" y2="20" stroke="#08080f" strokeWidth="2.5" strokeLinecap="round" />
          <line x1="310" y1="50" x2="295" y2="28" stroke="#08080f" strokeWidth="2.5" strokeLinecap="round" />
          <line x1="310" y1="50" x2="328" y2="32" stroke="#08080f" strokeWidth="2" strokeLinecap="round" />
        </g>
      </svg>
    </div>
  );
}
