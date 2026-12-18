# Folio — Apple Books-Inspired 3D PDF Reader

Production-ready 3D PDF reader built with **React**, **Vite**, **TypeScript**, **Framer Motion**, **PDF.js**, **react-pageflip (StPageFlip)**, **Supabase**, **Web Audio API**, and a secure **Vercel Serverless Gemini AI proxy**.

---

## Architecture Overview

- **Demo Mode (Signed Out):** Visitors immediately see 3 handcrafted sample PDF books (*On Paper & Light*, *The Quiet Architecture*, *Coastal Almanac*) as a read-only demo so anyone can test the 3D bookshelf, opening animation, matte paper themes, sound effects, and AI tools before signing in.
- **Cloud Library (Signed In):** Google OAuth + Email Magic Link via Supabase Auth. Each user's PDFs, extracted Page 1 covers, and reading progress (`current_page`, `progress`) sync privately across Mac, iPhone, and iPad using Supabase Postgres + private Storage bucket (`books`) with Row Level Security.
- **Local Caching:** PDFs are cached in IndexedDB for instant repeat opening on the same device. Reading progress syncs to Supabase with a **1-second debounce** after turning a page.
- **Secure Gemini AI Proxy (`/api/gemini`):** Keeps `GEMINI_API_KEY` strictly on the server so **Summarize Page** and **Highlight-to-Define** work for all visitors automatically. Users can also optionally enter their own key (BYOK, stored only in `localStorage`) via the **AI** settings modal.
- **Mobile & iPad Performance:**
  - Responsive shelf: **2 columns** (`< 640px`), **3 columns** (`640px–1024px`), **4 columns** (`> 1024px`).
  - `100dvh` + `viewport-fit=cover` + `env(safe-area-inset-*)` for iPhone notches, Dynamic Island, and Safari bars.
  - Single-page portrait mode on iPhone with horizontal swipe gestures; two-page spread on iPad and desktop.
  - Strict sliding render window (`page - 1`, `page`, `page + 1` on mobile; `left - 1` to `right + 1` on spreads), mobile DPR capped at `1.5`, and immediate canvas (`0x0`) & PDF.js page disposal to prevent iOS Safari memory crashes on 400+ page PDFs.
- **PWA Ready:** Includes `manifest.webmanifest`, `icon-192.png`, `icon-512.png`, `apple-touch-icon.png`, Apple mobile web app meta tags, and a lightweight Service Worker (`public/sw.js`).

---

## 1. Supabase Setup

1. Create a new project at [supabase.com](https://supabase.com).
2. Open **SQL Editor → New query**, paste the entire contents of [`supabase/schema.sql`](./supabase/schema.sql), and click **Run**.
   This creates:
   - The `public.books` table (`id`, `user_id`, `title`, `page_count`, `current_page`, `progress`, `pdf_path`, `cover_path`, `created_at`, `updated_at`) with `updated_at` trigger and per-user RLS policies.
   - A private Storage bucket named `books` with RLS policies enforcing `auth.uid()::text = (storage.foldername(name))[1]`.
3. Configure **Authentication**:
   - Go to **Authentication → Providers → Email** and enable **Magic Link / Email OTP**.
   - Go to **Authentication → Providers → Google** and add your Google OAuth Client ID & Secret (optional if you only want Email Magic Link).
   - Go to **Authentication → URL Configuration**:
     - Set **Site URL** to your production Vercel URL (e.g. `https://your-folio-app.vercel.app`).
     - Add **Redirect URLs**:
       - `https://your-folio-app.vercel.app`
       - `https://your-folio-app.vercel.app/**`
       - `http://localhost:5173`
       - `http://127.0.0.1:5173`
4. Copy your **Project URL** and **anon public key** from **Project Settings → API**.

---

## 2. Deploy to Vercel (GitHub → Auto-deploy)

1. Push this folder to a new GitHub repository.
2. Import the repository at [vercel.com/new](https://vercel.com/new):
   - **Framework Preset:** Vite
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
3. Add **Environment Variables** in **Vercel → Project Settings → Environment Variables**:
   - `VITE_SUPABASE_URL` → your Supabase Project URL
   - `VITE_SUPABASE_ANON_KEY` → your Supabase `anon` key
   - `GEMINI_API_KEY` → your Google AI Studio Gemini API key (**do NOT prefix with `VITE_`** — this stays private inside `/api/gemini`!)
4. Click **Deploy**.
5. Once live, copy your production URL into Supabase **Authentication → URL Configuration** (step 3 above) so OAuth and Magic Links redirect cleanly back to your deployed app.

---

## 3. Local Development

```bash
cp .env.example .env.local
# Fill in VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (optional for demo mode)
npm install
npm run dev
```

*Note:* Plain `vite dev` doesn't execute `/api/gemini` serverless functions. To test `/api/gemini` locally, either run `vercel dev` with `GEMINI_API_KEY` set, or enter a temporary personal key in the app's **AI** settings modal (BYOK fallback).
