import type { BookMeta, BookRecord } from '../types';
import { BOOKS_BUCKET, BOOKS_TABLE, supabase } from './supabase';
import { extractBookInfo } from './pdf';
import { deleteBookRecord, getBookRecord, saveBookRecord, updateBookProgress } from './db';

interface SupabaseBookRow {
  id: string;
  user_id: string;
  title: string;
  page_count: number;
  current_page: number;
  progress: number;
  pdf_path: string;
  cover_path: string;
  created_at: string;
  updated_at: string;
}

const VISUAL_META_KEY = 'folio-cloud-visual-meta';

interface VisualMeta {
  aspectRatio: number;
  spineHue: string;
  author?: string;
}

function readVisualMetaMap(): Record<string, VisualMeta> {
  try {
    const raw = localStorage.getItem(VISUAL_META_KEY);
    return raw ? (JSON.parse(raw) as Record<string, VisualMeta>) : {};
  } catch {
    return {};
  }
}

function saveVisualMeta(id: string, meta: VisualMeta): void {
  try {
    const map = readVisualMetaMap();
    map[id] = meta;
    localStorage.setItem(VISUAL_META_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

function deleteVisualMeta(id: string): void {
  try {
    const map = readVisualMetaMap();
    delete map[id];
    localStorage.setItem(VISUAL_META_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

function dataUrlToBlob(dataUrl: string): Blob {
  const [header, base64] = dataUrl.split(',');
  const mimeMatch = header.match(/data:(.*?);/);
  const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

export function computeProgress(currentPage: number, pageCount: number): number {
  if (pageCount <= 1) return 100;
  return Math.max(0, Math.min(100, Math.round((currentPage / pageCount) * 100)));
}

export async function fetchUserCloudBooks(userId: string): Promise<BookMeta[]> {
  if (!supabase) return [];

  const { data, error } = await supabase
    .from(BOOKS_TABLE)
    .select('id, user_id, title, page_count, current_page, progress, pdf_path, cover_path, created_at, updated_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });

  if (error) {
    throw error;
  }

  const rows = (data as SupabaseBookRow[]) ?? [];
  if (rows.length === 0) return [];

  // Batch sign all private cover URLs in a single round trip
  const coverPaths = rows.map((r) => r.cover_path).filter(Boolean);
  const signedMap = new Map<string, string>();
  if (coverPaths.length > 0) {
    const { data: signedData } = await supabase.storage
      .from(BOOKS_BUCKET)
      .createSignedUrls(coverPaths, 60 * 60); // 1 hour

    if (signedData) {
      for (const entry of signedData) {
        if (entry.path && entry.signedUrl) {
          signedMap.set(entry.path, entry.signedUrl);
        }
      }
    }
  }

  const visualMap = readVisualMetaMap();

  return rows.map((row) => {
    const cachedVisual = visualMap[row.id];
    const safeCurrent = Math.max(1, Math.min(row.page_count, row.current_page || 1));
    return {
      id: row.id,
      userId: row.user_id,
      title: row.title,
      author: cachedVisual?.author || 'Cloud Library',
      fileName: `${row.title}.pdf`,
      pageCount: row.page_count,
      aspectRatio: cachedVisual?.aspectRatio || 0.74,
      coverDataUrl: signedMap.get(row.cover_path) ?? '',
      fileSize: 0,
      lastPage: safeCurrent,
      progress: typeof row.progress === 'number' ? row.progress : computeProgress(safeCurrent, row.page_count),
      pdfPath: row.pdf_path,
      coverPath: row.cover_path,
      createdAt: new Date(row.created_at).getTime(),
      lastOpenedAt: new Date(row.updated_at).getTime(),
      isCloud: true,
      spineHue: cachedVisual?.spineHue || '#3d3126',
    };
  });
}

export async function uploadCloudBook(userId: string, file: File): Promise<BookMeta> {
  if (!supabase) {
    throw new Error('Supabase is not configured.');
  }

  const arrayBuffer = await file.arrayBuffer();
  const info = await extractBookInfo(arrayBuffer, file.name);
  const bookId = crypto.randomUUID();

  const pdfPath = `${userId}/${bookId}/document.pdf`;
  const coverPath = `${userId}/${bookId}/cover.jpg`;
  const coverBlob = dataUrlToBlob(info.coverDataUrl);

  // 1. Upload private PDF binary
  const pdfUpload = await supabase.storage
    .from(BOOKS_BUCKET)
    .upload(pdfPath, new Blob([arrayBuffer], { type: 'application/pdf' }), {
      contentType: 'application/pdf',
      upsert: false,
    });
  if (pdfUpload.error) {
    throw pdfUpload.error;
  }

  // 2. Upload extracted cover thumbnail
  const coverUpload = await supabase.storage
    .from(BOOKS_BUCKET)
    .upload(coverPath, coverBlob, {
      contentType: 'image/jpeg',
      upsert: false,
    });
  if (coverUpload.error) {
    // Roll back PDF upload
    await supabase.storage.from(BOOKS_BUCKET).remove([pdfPath]);
    throw coverUpload.error;
  }

  // 3. Insert DB row matching exact schema
  const { data: inserted, error: insertError } = await supabase
    .from(BOOKS_TABLE)
    .insert({
      id: bookId,
      user_id: userId,
      title: info.title,
      page_count: info.pageCount,
      current_page: 1,
      progress: 0,
      pdf_path: pdfPath,
      cover_path: coverPath,
    })
    .select('id, user_id, title, page_count, current_page, progress, pdf_path, cover_path, created_at, updated_at')
    .single();

  if (insertError) {
    await supabase.storage.from(BOOKS_BUCKET).remove([pdfPath, coverPath]);
    throw insertError;
  }

  const row = inserted as SupabaseBookRow;
  saveVisualMeta(bookId, {
    aspectRatio: info.aspectRatio,
    spineHue: info.spineHue,
    author: info.author,
  });

  // Cache locally in IndexedDB for instant repeat opening on this device
  const localRecord: BookRecord = {
    id: row.id,
    userId: row.user_id,
    title: row.title,
    author: info.author,
    fileName: file.name,
    pageCount: row.page_count,
    aspectRatio: info.aspectRatio,
    coverDataUrl: info.coverDataUrl,
    fileSize: arrayBuffer.byteLength,
    lastPage: 1,
    progress: 0,
    pdfPath,
    coverPath,
    createdAt: new Date(row.created_at).getTime(),
    lastOpenedAt: new Date(row.updated_at).getTime(),
    isCloud: true,
    spineHue: info.spineHue,
    pdfData: arrayBuffer,
  };

  try {
    await saveBookRecord(localRecord);
  } catch {
    // non-fatal if IndexedDB quota is tight on mobile
  }

  const { pdfData: _pdfData, ...meta } = localRecord;
  return meta;
}

export async function loadCloudBookPdfData(book: BookMeta): Promise<ArrayBuffer> {
  // 1. Check fast local IndexedDB cache first
  try {
    const cached = await getBookRecord(book.id);
    if (cached?.pdfData && cached.pdfData.byteLength > 0) {
      return cached.pdfData;
    }
  } catch {
    // continue to network
  }

  if (!supabase || !book.pdfPath) {
    throw new Error('Could not locate PDF file in cloud storage.');
  }

  // 2. Download from private Supabase Storage bucket
  const { data: blob, error } = await supabase.storage
    .from(BOOKS_BUCKET)
    .download(book.pdfPath);

  if (error || !blob) {
    throw error ?? new Error('Failed to download PDF from cloud storage.');
  }

  const arrayBuffer = await blob.arrayBuffer();

  // Opportunistically cache for instant offline/repeat opens
  try {
    await saveBookRecord({
      ...book,
      fileSize: arrayBuffer.byteLength,
      pdfData: arrayBuffer,
    });
  } catch {
    // ignore storage quota errors on mobile
  }

  return arrayBuffer;
}

export async function syncCloudBookProgress(
  bookId: string,
  currentPage: number,
  pageCount: number
): Promise<void> {
  const safePage = Math.max(1, Math.min(pageCount, currentPage));
  const progress = computeProgress(safePage, pageCount);

  // Update local cache immediately
  try {
    await updateBookProgress(bookId, safePage, progress);
  } catch {
    // ignore
  }

  if (!supabase) return;

  const { error } = await supabase
    .from(BOOKS_TABLE)
    .update({
      current_page: safePage,
      progress,
    })
    .eq('id', bookId);

  if (error) {
    console.warn('Failed to sync reading progress:', error.message);
  }
}

export async function deleteCloudBook(book: BookMeta): Promise<void> {
  if (!supabase) {
    throw new Error('Supabase is not configured.');
  }

  // 1. Delete DB row first (enforced by RLS)
  const { error: dbError } = await supabase
    .from(BOOKS_TABLE)
    .delete()
    .eq('id', book.id);

  if (dbError) {
    throw dbError;
  }

  // 2. Remove both private Storage objects
  const paths = [book.pdfPath, book.coverPath].filter((p): p is string => Boolean(p));
  if (paths.length > 0) {
    const { error: storageError } = await supabase.storage.from(BOOKS_BUCKET).remove(paths);
    if (storageError) {
      console.warn('Storage cleanup warning:', storageError.message);
    }
  }

  // 3. Evict local cache
  deleteVisualMeta(book.id);
  try {
    await deleteBookRecord(book.id);
  } catch {
    // ignore
  }
}
