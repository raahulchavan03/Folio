/// <reference types="vite/client" />

declare module 'react-pageflip' {
  import type React from 'react';

  export interface PageFlipEvent {
    data: number | string;
    object: unknown;
  }

  export interface HTMLFlipBookProps {
    width: number;
    height: number;
    size?: 'fixed' | 'stretch';
    minWidth?: number;
    maxWidth?: number;
    minHeight?: number;
    maxHeight?: number;
    drawShadow?: boolean;
    flippingTime?: number;
    usePortrait?: boolean;
    startZIndex?: number;
    autoSize?: boolean;
    maxShadowOpacity?: number;
    showCover?: boolean;
    mobileScrollSupport?: boolean;
    clickEventForward?: boolean;
    useMouseEvents?: boolean;
    swipeDistance?: number;
    showPageCorners?: boolean;
    disableFlipByClick?: boolean;
    startPage?: number;
    className?: string;
    style?: React.CSSProperties;
    onFlip?: (e: PageFlipEvent) => void;
    onChangeOrientation?: (e: PageFlipEvent) => void;
    onChangeState?: (e: PageFlipEvent) => void;
    onInit?: (e: PageFlipEvent) => void;
    onUpdate?: (e: PageFlipEvent) => void;
    children: React.ReactNode;
  }

  export interface FlipBookRef {
    pageFlip: () => {
      flipNext: (corner?: 'top' | 'bottom') => void;
      flipPrev: (corner?: 'top' | 'bottom') => void;
      flip: (page: number, corner?: 'top' | 'bottom') => void;
      turnToPage: (page: number) => void;
      turnToNextPage: () => void;
      turnToPrevPage: () => void;
      getCurrentPageIndex: () => number;
      getPageCount: () => number;
      updateFromHtml: (items: NodeListOf<HTMLElement> | HTMLElement[]) => void;
      getOrientation: () => 'portrait' | 'landscape';
    };
  }

  const HTMLFlipBook: React.ForwardRefExoticComponent<
    HTMLFlipBookProps & React.RefAttributes<FlipBookRef>
  >;

  export default HTMLFlipBook;
}
