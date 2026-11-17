'use client';

import { useState, useRef } from 'react';
import { useRouter } from 'next/navigation';
import GraveyardScene from '@/components/GraveyardScene';
import { SAMPLE_DOCUMENT, SAMPLE_FORMAT } from '@/lib/sample';
import styles from './page.module.css';

type Mode = 'url' | 'text';

/**
 * Home page — Dig input.
 * Offers three entry points: paste a URL, paste text/Markdown/HTML, or try the sample.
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
      // Store the submission in sessionStorage so the graveyard page can read it
      sessionStorage.setItem(
        'dlg-submission',
        JSON.stringify({ type, input }),
      );
      router.push('/graveyard');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
      setLoading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (mode === 'url') {
      const v = urlValue.trim();
      if (!v) { setError('Enter a URL to dig.'); return; }
      if (!isValidUrl(v)) { setError('That doesn\'t look like a valid http(s) URL.'); return; }
      await submit('url', v);
    } else {
      const v = textValue.trim();
      if (!v) { setError('Paste some text, Markdown, or HTML to dig.'); return; }
      // Detect format: basic heuristic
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
    // Auto-submit after a tick so the textarea renders
    setTimeout(async () => {
      await submit(SAMPLE_FORMAT, SAMPLE_DOCUMENT);
    }, 0);
  }

  return (
    <>
      <GraveyardScene />
      <main className={styles.page}>
        <div className={styles.card}>
          <h1 className={styles.heading}>Dead Link Graveyard</h1>
          <p className={styles.tagline}>
            Paste a page URL or some text to find broken links and retrieve
            archived copies from the Wayback Machine.
          </p>

          <form
            onSubmit={handleSubmit}
            noValidate
            aria-label="Link checker input"
          >
            <div className={styles.inputSection}>
              {/* Tab switcher */}
              <div role="group" aria-label="Input type" style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className={mode === 'url' ? styles.btnPrimary : styles.btnSecondary}
                  onClick={() => { setMode('url'); setError(''); }}
                  aria-pressed={mode === 'url'}
                >
                  Page URL
                </button>
                <button
                  type="button"
                  className={mode === 'text' ? styles.btnPrimary : styles.btnSecondary}
                  onClick={() => { setMode('text'); setError(''); }}
                  aria-pressed={mode === 'text'}
                >
                  Text / Markdown / HTML
                </button>
              </div>

              {mode === 'url' ? (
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
                    onChange={(e) => setUrlValue(e.target.value)}
                    autoComplete="off"
                    spellCheck={false}
                    aria-describedby={error ? 'input-error' : undefined}
                  />
                </div>
              ) : (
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
                    onChange={(e) => setTextValue(e.target.value)}
                    spellCheck={false}
                    aria-describedby={error ? 'input-error' : undefined}
                  />
                </div>
              )}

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
                  aria-label="Try the sample document"
                >
                  Try the sample
                </button>
              </div>
            </div>
          </form>
        </div>
      </main>
    </>
  );
}
