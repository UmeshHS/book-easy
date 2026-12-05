import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Copy, Check, ExternalLink, MessageCircle, Download } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from './ui/primitives';

export function QrShareCard({
  slug,
  businessName,
  compact = false,
}: {
  slug: string;
  businessName: string;
  compact?: boolean;
}) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const bookingUrl = `${origin}/book/${slug}`;

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(bookingUrl, {
      width: 240,
      margin: 2,
      color: { dark: '#0F172A', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [bookingUrl]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(bookingUrl);
      setCopied(true);
      toast.success('Booking link copied to clipboard');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('Could not copy link');
    }
  };

  const handleDownloadQr = () => {
    if (!qrDataUrl) return;
    const link = document.createElement('a');
    link.href = qrDataUrl;
    link.download = `${slug}-booking-qr.png`;
    link.click();
  };

  const whatsappShareUrl = `https://wa.me/?text=${encodeURIComponent(
    `Book your next appointment at ${businessName} online: ${bookingUrl}`
  )}`;

  return (
    <div
      className={`rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 ${
        compact ? 'p-4' : 'p-6'
      }`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center gap-5">
        <div className="shrink-0 flex flex-col items-center">
          {qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt={`QR code for ${businessName} booking page`}
              className="w-28 h-28 rounded-lg border border-slate-200 dark:border-slate-700 bg-white p-1"
            />
          ) : (
            <div className="w-28 h-28 rounded-lg bg-slate-100 dark:bg-slate-800 animate-pulse" />
          )}
        </div>
        <div className="min-w-0 flex-1 space-y-3">
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Public Booking URL</p>
            <p className="text-sm font-mono text-slate-900 dark:text-slate-100 truncate mt-0.5">
              /book/{slug}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={handleCopy}>
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy Link'}
            </Button>
            <a
              href={`/book/${slug}`}
              className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Open Page
            </a>
            <a
              href={whatsappShareUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-lg bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700 transition-colors whitespace-nowrap shrink-0"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              Share on WhatsApp
            </a>
            <Button type="button" variant="ghost" size="sm" onClick={handleDownloadQr}>
              <Download className="w-3.5 h-3.5" />
              Save QR
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
