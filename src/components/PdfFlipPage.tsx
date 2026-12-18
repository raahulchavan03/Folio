import React, { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from '../lib/pdf';

interface PdfFlipPageProps {
  pdfDoc: PDFDocumentProxy;
  pageNumber: number; // 1-indexed PDF page
  width: number;
  height: number;
  side: 'left' | 'right';
  shouldRender: boolean; // strict sliding window to prevent iOS Safari VRAM crashes
  selectable: boolean;
  onFlipEdgeClick?: (side: 'left' | 'right') => void;
}

interface PositionedSpan {
  str: string;
  left: number;
  top: number;
  fontSize: number;
  scaleX: number;
}

function getSafeDpr(): number {
  if (typeof window === 'undefined') return 1;
  const raw = window.devicePixelRatio || 1;
  const isMobileOrTouch =
    window.innerWidth < 1024 ||
    (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches);
  // Cap DPR aggressively on iOS/iPadOS to avoid WebKit canvas memory limits on 400+ page PDFs
  return Math.min(raw, isMobileOrTouch ? 1.5 : 2);
}

export const PdfFlipPage = React.forwardRef<HTMLDivElement, PdfFlipPageProps>(
  ({ pdfDoc, pageNumber, width, height, side, shouldRender, selectable, onFlipEdgeClick }, ref) => {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const [textSpans, setTextSpans] = useState<PositionedSpan[]>([]);
    const [rendered, setRendered] = useState(false);

    useEffect(() => {
      const canvas = canvasRef.current;

      // Dispose GPU canvas backing store & text nodes immediately when leaving active window
      if (!shouldRender) {
        if (canvas) {
          canvas.width = 0;
          canvas.height = 0;
        }
        setRendered(false);
        setTextSpans([]);
        return;
      }

      let cancelled = false;
      let renderTask: { cancel: () => void; promise: Promise<void> } | null = null;

      async function renderPage() {
        try {
          const page = await pdfDoc.getPage(pageNumber);
          if (cancelled) return;

          const baseViewport = page.getViewport({ scale: 1 });
          const fitScale = Math.min(width / baseViewport.width, height / baseViewport.height);
          const dpr = getSafeDpr();

          const drawViewport = page.getViewport({ scale: fitScale * dpr });
          const cssViewport = page.getViewport({ scale: fitScale });

          const offsetX = (width - cssViewport.width) / 2;
          const offsetY = (height - cssViewport.height) / 2;

          const activeCanvas = canvasRef.current;
          if (activeCanvas) {
            const targetW = Math.ceil(width * dpr);
            const targetH = Math.ceil(height * dpr);
            activeCanvas.width = targetW;
            activeCanvas.height = targetH;

            const ctx = activeCanvas.getContext('2d', { alpha: false });
            if (ctx) {
              ctx.fillStyle = '#f5f0e6';
              ctx.fillRect(0, 0, targetW, targetH);

              ctx.save();
              ctx.translate(offsetX * dpr, offsetY * dpr);
              renderTask = page.render({
                canvasContext: ctx,
                viewport: drawViewport,
              }) as { cancel: () => void; promise: Promise<void> };
              await renderTask.promise;
              ctx.restore();
              if (!cancelled) setRendered(true);
            }
          }

          // Release PDF.js page resources after rendering text spans
          const textContent = await page.getTextContent();
          if (cancelled) {
            page.cleanup();
            return;
          }

          const spans: PositionedSpan[] = [];
          const measureCanvas = document.createElement('canvas');
          const mCtx = measureCanvas.getContext('2d');

          for (const rawItem of textContent.items) {
            if (!('str' in rawItem) || !rawItem.str) continue;
            const item = rawItem;
            const tx = item.transform;
            const fontSizePdf = Math.hypot(tx[2], tx[3]) || Math.abs(tx[0]) || 10;
            const fontSize = Math.max(4, fontSizePdf * fitScale);

            const x = offsetX + tx[4] * fitScale;
            const yBaseline = offsetY + (baseViewport.height - tx[5]) * fitScale;
            const top = yBaseline - fontSize * 0.88;

            let scaleX = 1;
            if (item.width && mCtx) {
              mCtx.font = `${fontSize}px Georgia, serif`;
              const measured = mCtx.measureText(item.str).width;
              const target = item.width * fitScale;
              if (measured > 0.5 && target > 0.5) {
                scaleX = Math.max(0.65, Math.min(1.6, target / measured));
              }
            }

            spans.push({
              str: item.str,
              left: x,
              top,
              fontSize,
              scaleX,
            });
          }

          // Shrink temporary measurement canvas immediately
          measureCanvas.width = 0;
          measureCanvas.height = 0;
          page.cleanup();

          if (!cancelled) {
            setTextSpans(spans);
          }
        } catch (err) {
          if (
            err &&
            typeof err === 'object' &&
            'name' in err &&
            err.name === 'RenderingCancelledException'
          ) {
            return;
          }
        }
      }

      void renderPage();

      return () => {
        cancelled = true;
        if (renderTask) {
          try {
            renderTask.cancel();
          } catch {
            // ignore
          }
        }
      };
    }, [pdfDoc, pageNumber, width, height, shouldRender]);

    // Ensure full backing-store release on unmount
    useEffect(() => {
      const canvas = canvasRef.current;
      return () => {
        if (canvas) {
          canvas.width = 0;
          canvas.height = 0;
        }
      };
    }, []);

    return (
      <div
        ref={ref}
        className="flip-page"
        data-pdf-page={pageNumber}
        style={{ width, height }}
      >
        <canvas
          ref={canvasRef}
          className="flip-page-canvas"
          style={{
            width: '100%',
            height: '100%',
            opacity: rendered ? 1 : 0.25,
            transition: 'opacity 0.2s ease',
          }}
        />

        <div className="matte-paper-grain" />

        <div className={side === 'left' ? 'page-spine-shadow-left' : 'page-spine-shadow-right'} />

        {selectable && shouldRender && textSpans.length > 0 && (
          <div
            className="pdf-text-layer"
            data-pdf-page={pageNumber}
            onMouseDown={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
          >
            {textSpans.map((span, idx) => (
              <span
                key={idx}
                style={{
                  left: `${span.left}px`,
                  top: `${span.top}px`,
                  fontSize: `${span.fontSize}px`,
                  fontFamily: 'Georgia, serif',
                  transform: span.scaleX !== 1 ? `scaleX(${span.scaleX})` : undefined,
                }}
              >
                {span.str}
              </span>
            ))}
          </div>
        )}

        {onFlipEdgeClick && (
          <div
            className={`flip-edge-hint ${side}`}
            title={side === 'left' ? 'Previous page' : 'Next page'}
            onClick={(e) => {
              e.stopPropagation();
              onFlipEdgeClick(side);
            }}
          />
        )}

        <div
          style={{
            position: 'absolute',
            bottom: 10,
            [side === 'left' ? 'left' : 'right']: 14,
            fontSize: 10,
            letterSpacing: '0.06em',
            color: 'var(--page-ink)',
            opacity: 0.34,
            pointerEvents: 'none',
            zIndex: 7,
            fontFamily: 'var(--font-sans)',
          }}
        >
          {pageNumber}
        </div>
      </div>
    );
  }
);

PdfFlipPage.displayName = 'PdfFlipPage';

interface EndpaperPageProps {
  title: string;
  author: string;
  pageCount: number;
  variant: 'front' | 'back';
  side: 'left' | 'right';
}

export const EndpaperPage = React.forwardRef<HTMLDivElement, EndpaperPageProps>(
  ({ title, author, pageCount, variant, side }, ref) => (
    <div ref={ref} className="flip-page">
      <div className="endpaper-page">
        <div className="endpaper-bookplate">
          {variant === 'front' ? (
            <>
              <div
                style={{
                  fontSize: 10,
                  letterSpacing: '0.18em',
                  textTransform: 'uppercase',
                  opacity: 0.58,
                  marginBottom: 14,
                }}
              >
                Ex Libris
              </div>
              <div
                style={{
                  fontFamily: 'var(--font-serif)',
                  fontSize: 22,
                  lineHeight: 1.24,
                  fontWeight: 500,
                }}
              >
                {title}
              </div>
              <div
                style={{
                  width: 36,
                  height: 1,
                  background: 'currentColor',
                  opacity: 0.25,
                  margin: '16px auto',
                }}
              />
              <div style={{ fontSize: 12.5, opacity: 0.72 }}>{author}</div>
              <div style={{ fontSize: 11, opacity: 0.5, marginTop: 12 }}>
                {pageCount} {pageCount === 1 ? 'page' : 'pages'}
              </div>
            </>
          ) : (
            <>
              <div
                style={{
                  fontFamily: 'var(--font-serif)',
                  fontStyle: 'italic',
                  fontSize: 18,
                  opacity: 0.75,
                }}
              >
                Finis
              </div>
              <div style={{ fontSize: 11.5, opacity: 0.52, marginTop: 8 }}>
                {title}
              </div>
            </>
          )}
        </div>
      </div>
      <div className="matte-paper-grain" />
      <div className={side === 'left' ? 'page-spine-shadow-left' : 'page-spine-shadow-right'} />
    </div>
  )
);

EndpaperPage.displayName = 'EndpaperPage';
