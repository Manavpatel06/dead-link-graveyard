'use client';

import { useRef, useState } from 'react';
import styles from './CopyButton.module.css';

interface CopyButtonProps {
  text: string;
  /** Visible button label */
  label: string;
  /** aria-label override — use when the visible label is too short to be self-describing */
  ariaLabel?: string;
}

/**
 * Copies `text` to the clipboard on click.
 * Falls back to selecting a hidden input when the clipboard API is unavailable.
 * Shows "Copied!" for 2 seconds on success.
 */
export default function CopyButton({ text, label, ariaLabel }: CopyButtonProps) {
  const [copied, setCopied] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  async function handleClick() {
    let success = false;

    if (navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(text);
        success = true;
      } catch {
        // fall through to textarea fallback
      }
    }

    if (!success && inputRef.current) {
      inputRef.current.select();
      try {
        document.execCommand('copy');
        success = true;
      } catch {
        // give up silently
      }
    }

    if (success) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={`${styles.btn} ${copied ? styles.copied : ''}`}
        aria-label={copied ? 'Copied!' : (ariaLabel ?? label)}
      >
        {copied ? '✓ Copied!' : label}
      </button>
      {/* Fallback for environments where clipboard API is unavailable */}
      <textarea
        ref={inputRef}
        className={styles.hiddenInput}
        value={text}
        readOnly
        tabIndex={-1}
        aria-hidden="true"
      />
    </>
  );
}
