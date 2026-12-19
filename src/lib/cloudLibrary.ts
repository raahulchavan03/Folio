import type { BookMeta, BookRecord } from '../types';
import { BOOKS_BUCKET, BOOKS_TABLE, formatErrorMessage, supabase } from './supabase';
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

const MAX_UPLOAD_BYTES = 100 * 1024 * 1024; // Matches bucket file_size_limit (100 MB)

interface VisualMeta {
  aspectRatio: number;
  spineHue: string;
  author?: string;
}

function visualMetaKey(userId: string): string {
  return `folio-cloud-visual-meta:${userId}`;
}

function readVisualMetaMap(userId: string): Record<string, VisualMeta> {
  try {
    const raw = localStorage.getItem(visualMetaKey(userId));
    return raw ? (JSON.parse(raw) as Record<string, VisualMeta>) : {};
  } catch {
    return {};
  }
}

function saveVisualMeta(userId: string, id: string, meta: VisualMeta): void {
  try {
    const map = readVisualMetaMap(userId);
    map[id] = meta;
    localStorage.setItem(visualMetaKey(userId), JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

function deleteVisualMeta(userId: string, id: string): void {
  try {
    const map = readVisualMetaMap(userId);
    delete map[id];
    localStorage.setItem(visualMetaKey(userId), JSON.stringify(map));
  } catch {
    // ignore
  }
}

function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  // Safe RFC4122 v4 fallback for older mobile WebViews
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

async function requireActiveUserId(expectedUserId?: string): Promise<string> {
  if (!supabase) {
    throw new Error('Supabase is not configured. Check VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.');
  }
  const { data, error } = await supabase.auth.getSession();
  if (error) {
    throw new Error(`Authentication check failed: ${formatErrorMessage(error, 'Please sign in again.')}`);
  }
  const activeId = data.session?.user?.id;
  if (!activeId) {
    throw new Error('Your session expired. Please sign in again to continue.');
  }
  if (expectedUserId && activeId !== expectedUserId) {
    throw new Error('Active account changed. Please refresh and try again.');
  }
  return activeId;
}

export function computeProgress(currentPage: number, pageCount: number): number {
  if (pageCount <= 1) return 100;
  return Math.max(0, Math.min(100, Math.round((currentPage / pageCount) * 100)));
}

export async function fetchUserCloudBooks(userId: string): Promise<BookMeta[]> {
  if (!supabase) return [];
  const activeUserId = await requireActiveUserId(userId);

  const { data, error } = await supabase
    .from(BOOKS_TABLE)
    .select('id, user_id, title, page_count, current_page, progress, pdf_path, cover_path, created_at, updated_at')
    .eq('user_id', activeUserId)
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(`Failed to load your books: ${formatErrorMessage(error, 'Unknown database error.')}`);
  }

  const rows = (data as SupabaseBookRow[]) ?? [];
  if (rows.length === 0) return [];

  // Batch sign private cover URLs (24h expiry so covers remain crisp across sessions)
  const coverPaths = rows.map((r) => r.cover_path).filter(Boolean);
  const signedMap = new Map<string, string>();
  if (coverPaths.length > 0) {
    const { data: signedData, error: signErr } = await supabase.storage
      .from(BOOKS_BUCKET)
      .createSignedUrls(coverPaths, 60 * 60 * 24);

    if (signErr) {
      console.warn('Cover URL signing error:', signErr);
    } else if (signedData) {
      for (const entry of signedData) {
        if (entry.path && entry.signedUrl) {
          signedMap.set(entry.path, entry.signedUrl);
        } else if (entry.error) {
          console.warn('Failed to sign cover:', entry.path, entry.error);
        }
      }
    }
  }

  const visualMap = readVisualMetaMap(activeUserId);

  const results: BookMeta[] = [];
  for (const row of rows) {
    const cachedVisual = visualMap[row.id];
    const safeCurrent = Math.max(1, Math.min(row.page_count, row.current_page || 1));
    let coverUrl = signedMap.get(row.cover_path) ?? '';

    // Fallback to same-user local IndexedDB cached cover if signed URL is unavailable
    if (!coverUrl) {
      try {
        const cached = await getBookRecord(row.id);
        if (cached && cached.userId === activeUserId && cached.coverDataUrl) {
          coverUrl = cached.coverDataUrl;
        }
      } catch {
        // ignore
      }
    }

    results.push({
      id: row.id,
      userId: row.user_id,
      title: row.title,
      author: cachedVisual?.author || 'Cloud Library',
      fileName: `${row.title}.pdf`,
      pageCount: row.page_count,
      aspectRatio: cachedVisual?.aspectRatio || 0.74,
      coverDataUrl: coverUrl,
      fileSize: 0,
      lastPage: safeCurrent,
      progress:
        typeof row.progress === 'number'
          ? row.progress
          : computeProgress(safeCurrent, row.page_count),
      pdfPath: row.pdf_path,
      coverPath: row.cover_path,
      createdAt: new Date(row.created_at).getTime(),
      lastOpenedAt: new Date(row.updated_at).getTime(),
      isCloud: true,
      spineHue: cachedVisual?.spineHue || '#3d3126',
    });
  }

  return results;
}

export async function uploadCloudBook(userId: string, file: File): Promise<BookMeta> {
  if (!supabase) {
    throw new Error('Supabase is not configured. Check your Vercel environment variables.');
  }

  // Verify live JWT session so Storage RLS `auth.uid()::text = (storage.foldername(name))[1]` succeeds
  const activeUserId = await requireActiveUserId(userId);

  if (file.size === 0) {
    throw new Error('This PDF file appears to be empty (0 bytes).');
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    const mb = (file.size / (1024 * 1024)).toFixed(1);
    throw new Error(`This PDF is ${mb} MB, which exceeds the 100 MB upload limit.`);
  }

  // 1. Read PDF bytes & keep an untouched copy for Storage upload
  let pdfBytes: ArrayBuffer;
  try {
    pdfBytes = await file.arrayBuffer();
  } catch (err) {
    throw new Error(`Could not read file bytes: ${formatErrorMessage(err, 'Try selecting the file again.')}`);
  }

  // 2. Extract Page 1 cover & PDF metadata
  let info;
  try {
    info = await extractBookInfo(pdfBytes.slice(0), file.name);
  } catch (err) {
    throw new Error(
      `Could not parse PDF / generate Page 1 cover: ${formatErrorMessage(err, 'File may be corrupted or password-protected.')}`
    );
  }

  const bookId = generateUuid();
  // Exact RLS-compliant path structure: "<auth.uid()>/<book_id>/<filename>"
  const pdfPath = `${activeUserId}/${bookId}/document.pdf`;
  const coverPath = `${activeUserId}/${bookId}/cover.jpg`;

  // 3. Upload private PDF binary to Supabase Storage bucket "books"
  const pdfUpload = await supabase.storage
    .from(BOOKS_BUCKET)
    .upload(pdfPath, new Blob([pdfBytes], { type: 'application/pdf' }), {
      contentType: 'application/pdf',
      upsert: false,
    });

  if (pdfUpload.error) {
    console.error('[uploadCloudBook] Storage PDF upload failed:', pdfUpload.error);
    throw new Error(
      `PDF storage upload failed: ${formatErrorMessage(pdfUpload.error, 'Check Supabase "books" bucket RLS policies.')}`
    );
  }

  // 4. Upload extracted JPEG cover thumbnail
  const coverUpload = await supabase.storage
    .from(BOOKS_BUCKET)
    .upload(coverPath, info.coverBlob, {
      contentType: 'image/jpeg',
      upsert: false,
    });

  if (coverUpload.error) {
    console.error('[uploadCloudBook] Storage cover upload failed:', coverUpload.error);
    await supabase.storage.from(BOOKS_BUCKET).remove([pdfPath]);
    throw new Error(
      `Cover upload failed: ${formatErrorMessage(coverUpload.error, 'Check Supabase "books" bucket permissions.')}`
    );
  }

  // 5. Insert metadata row into public.books table
  const { data: inserted, error: insertError } = await supabase
    .from(BOOKS_TABLE)
    .insert({
      id: bookId,
      user_id: activeUserId,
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
    console.error('[uploadCloudBook] DB insert failed:', insertError);
    await supabase.storage.from(BOOKS_BUCKET).remove([pdfPath, coverPath]);
    throw new Error(
      `Database save failed: ${formatErrorMessage(insertError, 'Check public.books table schema & RLS policies.')}`
    );
  }

  const row = inserted as SupabaseBookRow;
  saveVisualMeta(activeUserId, bookId, {
    aspectRatio: info.aspectRatio,
    spineHue: info.spineHue,
    author: info.author,
  });

  // Cache locally in IndexedDB tagged with activeUserId for instant repeat opening
  const localRecord: BookRecord = {
    id: row.id,
    userId: row.user_id,
    title: row.title,
    author: info.author,
    fileName: file.name,
    pageCount: row.page_count,
    aspectRatio: info.aspectRatio,
    coverDataUrl: info.coverDataUrl,
    fileSize: pdfBytes.byteLength,
    lastPage: 1,
    progress: 0,
    pdfPath,
    coverPath,
    createdAt: new Date(row.created_at).getTime(),
    lastOpenedAt: new Date(row.updated_at).getTime(),
    isCloud: true,
    spineHue: info.spineHue,
    pdfData: pdfBytes,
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
  const activeUserId = await requireActiveUserId(book.userId);

  // 1. Check same-user local IndexedDB cache first
  try {
    const cached = await getBookRecord(book.id);
    if (cached && cached.userId === activeUserId && cached.pdfData && cached.pdfData.byteLength > 0) {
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
    throw new Error(
      `Failed to download PDF: ${formatErrorMessage(error, 'File could not be retrieved from storage.')}`
    );
  }

  const arrayBuffer = await blob.arrayBuffer();

  // Opportunistically cache scoped to activeUserId
  try {
    await saveBookRecord({
      ...book,
      userId: activeUserId,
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
  const activeUserId = await requireActiveUserId(book.userId);
  if (!supabase) {
    throw new Error('Supabase is not configured.');
  }

  // 1. Delete DB row first (enforced by RLS)
  const { error: dbError } = await supabase
    .from(BOOKS_TABLE)
    .delete()
    .eq('id', book.id)
    .eq('user_id', activeUserId);

  if (dbError) {
    throw new Error(`Failed to delete book record: ${formatErrorMessage(dbError, 'Database delete failed.')}`);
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
  deleteVisualMeta(activeUserId, book.id);
  try {
    await deleteBookRecord(book.id);
  } catch {
    // ignore
  }
}
