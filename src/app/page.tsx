'use client';

import { useState, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { SAMPLE_DOCUMENT, SAMPLE_FORMAT } from '@/lib/sample';
import styles from './page.module.css';

type Mode = 'url' | 'text';

/**
 * Home page — churchyard gate with the title on the lintel; noticeboard
 * holds the input. Three ways in: page URL, pasted text, or the sample.
 */
export default function HomePage() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>('url');
  const [urlValue, setUrlValue] = useState('');
  const [textValue, setTextValue] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  function isValidUrl(raw: string): boolean {
    try {
      const u = new URL(raw.trim());
      return u.protocol === 'http:' || u.protocol === 'https:';
    } catch {
      return false;
    }
  }

  async function submit(type: string, input: string) {
    setError('');
    setLoading(true);
    try {
      sessionStorage.setItem('dlg-submission', JSON.stringify({ type, input }));
      router.push('/graveyard');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong. Try again.');
      setLoading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (mode === 'url') {
      const v = urlValue.trim();
      if (!v) { setError('Enter a page URL to dig.'); return; }
      if (!isValidUrl(v)) { setError('That is not a valid http or https URL. Check the address and try again.'); return; }
      await submit('url', v);
    } else {
      const v = textValue.trim();
      if (!v) { setError('Paste some text, Markdown, or HTML to dig.'); return; }
      const fmt = v.startsWith('<') ? 'html'
        : v.includes('](') || v.includes('**') ? 'markdown'
        : 'text';
      await submit(fmt, v);
    }
  }

  function handleSample() {
    setMode('text');
    setTextValue(SAMPLE_DOCUMENT);
    setError('');
    setTimeout(() => {
      void submit(SAMPLE_FORMAT, SAMPLE_DOCUMENT);
    }, 0);
  }

  return (
    <main className={styles.page}>
      <div className={styles.entryRow}>

        {/* Churchyard gate — SVG, title carved on lintel */}
        <div className={styles.gateSide}>
          <svg
            className={styles.gateSvg}
            viewBox="0 0 220 300"
            xmlns="http://www.w3.org/2000/svg"
            role="img"
            aria-label="Churchyard gate"
          >
            {/* Left post */}
            <rect x="18" y="90" width="22" height="200" fill="#1c2e28" />
            {/* Hatching on left post */}
            <line x1="20" y1="95"  x2="38" y2="113" stroke="#2a3e36" strokeWidth="1"/>
            <line x1="20" y1="108" x2="38" y2="126" stroke="#2a3e36" strokeWidth="1"/>
            <line x1="20" y1="121" x2="38" y2="139" stroke="#2a3e36" strokeWidth="1"/>
            <line x1="20" y1="134" x2="38" y2="152" stroke="#2a3e36" strokeWidth="1"/>
            <line x1="20" y1="147" x2="38" y2="165" stroke="#2a3e36" strokeWidth="1"/>
            <line x1="20" y1="160" x2="38" y2="178" stroke="#2a3e36" strokeWidth="1"/>
            <line x1="20" y1="173" x2="38" y2="191" stroke="#2a3e36" strokeWidth="1"/>
            <line x1="20" y1="186" x2="38" y2="204" stroke="#2a3e36" strokeWidth="1"/>
            <line x1="20" y1="199" x2="38" y2="217" stroke="#2a3e36" strokeWidth="1"/>
            <line x1="20" y1="212" x2="38" y2="230" stroke="#2a3e36" strokeWidth="1"/>
            <line x1="20" y1="225" x2="38" y2="243" stroke="#2a3e36" strokeWidth="1"/>
            <line x1="20" y1="238" x2="38" y2="256" stroke="#2a3e36" strokeWidth="1"/>
            <line x1="20" y1="251" x2="38" y2="269" stroke="#2a3e36" strokeWidth="1"/>
            <line x1="20" y1="264" x2="38" y2="282" stroke="#2a3e36" strokeWidth="1"/>
            {/* Right post */}
            <rect x="180" y="90" width="22" height="200" fill="#1c2e28" />
            {/* Hatching on right post */}
            <line x1="182" y1="95"  x2="200" y2="113" stroke="#2a3e36" strokeWidth="1"/>
            <line x1="182" y1="108" x2="200" y2="126" stroke="#2a3e36" strokeWidth="1"/>
            <line x1="182" y1="121" x2="200" y2="139" stroke="#2a3e36" strokeWidth="1"/>
            <line x1="182" y1="134" x2="200" y2="152" stroke="#2a3e36" strokeWidth="1"/>
            <line x1="182" y1="147" x2="200" y2="165" stroke="#2a3e36" strokeWidth="1"/>
            <line x1="182" y1="160" x2="200" y2="178" stroke="#2a3e36" strokeWidth="1"/>
            <line x1="182" y1="173" x2="200" y2="191" stroke="#2a3e36" strokeWidth="1"/>
            <line x1="182" y1="186" x2="200" y2="204" stroke="#2a3e36" strokeWidth="1"/>
            <line x1="182" y1="199" x2="200" y2="217" stroke="#2a3e36" strokeWidth="1"/>
            <line x1="182" y1="212" x2="200" y2="230" stroke="#2a3e36" strokeWidth="1"/>
            <line x1="182" y1="225" x2="200" y2="243" stroke="#2a3e36" strokeWidth="1"/>
            <line x1="182" y1="238" x2="200" y2="256" stroke="#2a3e36" strokeWidth="1"/>
            <line x1="182" y1="251" x2="200" y2="269" stroke="#2a3e36" strokeWidth="1"/>
            <line x1="182" y1="264" x2="200" y2="282" stroke="#2a3e36" strokeWidth="1"/>
            {/* Arch — outer shape */}
            <path
              d="M 18 90 Q 18 10 110 10 Q 202 10 202 90 L 202 100 L 18 100 Z"
              fill="#1c2e28"
            />
            {/* Arch inner cutout (opening) */}
            <path
              d="M 30 90 Q 30 24 110 24 Q 190 24 190 90 L 190 98 L 30 98 Z"
              fill="var(--yew)"
            />
            {/* Lintel crossbar */}
            <rect x="18" y="88" width="184" height="14" fill="#1c2e28" />
            {/* Lintel hatching */}
            <line x1="20" y1="90" x2="40" y2="100" stroke="#2a3e36" strokeWidth="1"/>
            <line x1="35" y1="90" x2="55" y2="100" stroke="#2a3e36" strokeWidth="1"/>
            <line x1="50" y1="90" x2="70" y2="100" stroke="#2a3e36" strokeWidth="1"/>
            <line x1="65" y1="90" x2="85" y2="100" stroke="#2a3e36" strokeWidth="1"/>
            <line x1="80" y1="90" x2="100" y2="100" stroke="#2a3e36" strokeWidth="1"/>
            <line x1="95" y1="90" x2="115" y2="100" stroke="#2a3e36" strokeWidth="1"/>
            <line x1="110" y1="90" x2="130" y2="100" stroke="#2a3e36" strokeWidth="1"/>
            <line x1="125" y1="90" x2="145" y2="100" stroke="#2a3e36" strokeWidth="1"/>
            <line x1="140" y1="90" x2="160" y2="100" stroke="#2a3e36" strokeWidth="1"/>
            <line x1="155" y1="90" x2="175" y2="100" stroke="#2a3e36" strokeWidth="1"/>
            <line x1="170" y1="90" x2="190" y2="100" stroke="#2a3e36" strokeWidth="1"/>
            <line x1="185" y1="90" x2="202" y2="99" stroke="#2a3e36" strokeWidth="1"/>
            {/* Title text on the arch — carved */}
            <text
              x="110"
              y="52"
              textAnchor="middle"
              fontFamily="var(--font-imfell), Georgia, serif"
              fontSize="13"
              fontWeight="400"
              fill="#8A9A94"
              letterSpacing="1"
            >
              Dead Link
            </text>
            <text
              x="110"
              y="70"
              textAnchor="middle"
              fontFamily="var(--font-imfell), Georgia, serif"
              fontSize="13"
              fontWeight="400"
              fill="#8A9A94"
              letterSpacing="1"
            >
              Graveyard
            </text>
            {/* Post cap stones */}
            <rect x="14" y="84" width="30" height="8" rx="1" fill="#243830" />
            <rect x="176" y="84" width="30" height="8" rx="1" fill="#243830" />
            {/* Ground */}
            <rect x="0" y="288" width="220" height="12" fill="#1c2e28" />
          </svg>
        </div>

        {/* Noticeboard */}
        <div className={styles.noticeboard} role="main" aria-label="Dig input">
          <h1 style={{
            fontFamily: 'var(--font-imfell), Georgia, serif',
            fontSize: '1.9rem',
            color: 'var(--bone)',
            marginBottom: '10px',
            fontWeight: 400,
          }}>
            Dead Link Graveyard
          </h1>

          <p className={styles.tagline}>
            Finds broken links in any page or document and retrieves archived copies from the Wayback Machine.
          </p>

          <form onSubmit={handleSubmit} noValidate aria-label="Link checker input">
            <div className={styles.inputSection}>

              <div className={styles.fieldGroup}>
                <label className={styles.label} htmlFor="url-input">
                  Page URL
                </label>
                <input
                  id="url-input"
                  type="url"
                  className={styles.input}
                  placeholder="https://example.com/article"
                  value={urlValue}
                  onChange={(e) => { setUrlValue(e.target.value); setMode('url'); }}
                  autoComplete="off"
                  spellCheck={false}
                  aria-describedby={error ? 'input-error' : undefined}
                />
              </div>

              <div className={styles.orLine} aria-hidden="true">or paste text</div>

              <div className={styles.fieldGroup}>
                <label className={styles.label} htmlFor="text-input">
                  Text, Markdown, or HTML
                </label>
                <textarea
                  id="text-input"
                  ref={textareaRef}
                  className={`${styles.input} ${styles.textarea}`}
                  placeholder="Paste your Markdown, HTML, or plain text here…"
                  value={textValue}
                  onChange={(e) => { setTextValue(e.target.value); setMode('text'); }}
                  spellCheck={false}
                  aria-describedby={error ? 'input-error' : undefined}
                />
              </div>

              {error && (
                <div id="input-error" className={styles.error} role="alert">
                  {error}
                </div>
              )}

              <div className={styles.actions}>
                <button
                  type="submit"
                  className={styles.btnPrimary}
                  disabled={loading}
                  aria-busy={loading}
                >
                  {loading ? 'Digging…' : 'Dig'}
                </button>

                <button
                  type="button"
                  className={styles.btnSecondary}
                  onClick={handleSample}
                  disabled={loading}
                >
                  Try the sample
                </button>
              </div>

            </div>
          </form>
        </div>

      </div>
    </main>
  );
}
