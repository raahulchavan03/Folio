export type ReaderTheme = 'paper' | 'sepia' | 'dark';

export interface BookMeta {
  id: string;
  userId?: string;
  title: string;
  author: string;
  fileName: string;
  pageCount: number;
  aspectRatio: number; // width / height of page 1
  coverDataUrl: string; // data URL (samples) or signed/object URL (cloud)
  fileSize: number;
  lastPage: number; // 1-indexed current PDF page (mirrors current_page in Supabase)
  progress: number; // 0..100 integer percentage (mirrors progress in Supabase)
  pdfPath?: string; // Storage path in Supabase "books" bucket
  coverPath?: string; // Storage path in Supabase "books" bucket
  createdAt: number;
  lastOpenedAt: number;
  isSample?: boolean;
  isCloud?: boolean;
  spineHue?: string;
}

export interface BookRecord extends BookMeta {
  pdfData: ArrayBuffer;
}

export interface ShelfRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface GeminiSettings {
  /** Optional user-supplied BYOK Gemini API key stored only in localStorage */
  apiKey: string;
  model: string;
}

export interface SummaryResult {
  headline: string;
  summary: string;
  keyPoints: string[];
  notableTerms: { term: string; meaning: string }[];
  spreadLabel: string;
  generatedAt: number;
}

export interface DefinitionResult {
  term: string;
  kind: 'word' | 'phrase' | 'sentence';
  partOfSpeech: string;
  definition: string;
  contextualMeaning: string;
  example: string;
}

export interface SelectionState {
  text: string;
  context: string;
  pageNumber: number | null;
  rect: {
    left: number;
    top: number;
    width: number;
    height: number;
  };
}
