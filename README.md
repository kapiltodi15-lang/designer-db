# Interior Designers Database (GitHub Pages + Supabase)

A zero-build, mobile-friendly **Interior Designers Database** web application with **open link access** (no admin login required), **inline editing**, **Sales Team management in Settings**, and **Area-wise multi-tab Excel reporting** powered by **GitHub Pages** and **Supabase**.

---

## Key Features

- **Open Access Link**: Anyone with the link can add, view, edit, and download Excel reports—no admin login or PIN required.
- **Fields**:
  1. **Name of the Person** *(Mandatory)*
  2. **Name of the Firm** *(Mandatory)*
  3. **Area of the Firm** *(Mandatory — with autocomplete from existing areas)*
  4. **East or West** *(Optional)*
  5. **Mobile Number** *(Optional — with duplicate warning + 1-tap Call & WhatsApp)*
  6. **Address of the Firm** *(Optional — with 1-tap Google Maps link)*
  7. **Remarks** *(Optional)*
- **Edit Any Entry**: Click **Edit** on any designer row or mobile card to update any field.
- **Area-Wise Multi-Tab Excel Export (`.xlsx`)**:
  - Downloads an Excel workbook where **each unique Area of the Firm is created as its own sheet tab** (e.g. `Andheri`, `Bandra`, `Powai`), sorted alphabetically.
  - Optional `"Area Summary"` overview sheet tab showing counts per Area and East/West split.
  - Automatic Excel sheet-name sanitization (31-char limit, forbidden character cleanup, deduplication).
- **Sales Team Management (Settings Tab)**:
  - Add and delete sales team people under **Settings**.

---

## 1. Supabase Setup

1. Open your project at [Supabase](https://supabase.com).
2. Go to **SQL Editor** -> **New Query**.
3. Copy the entire contents of [`supabase/schema.sql`](supabase/schema.sql) and click **Run**.
   - Creates `public.interior_designers`
   - Creates `public.designer_sales_team`
   - Configures indexes, `updated_at` trigger, and open RLS policies for `anon` link access.
4. Go to **Project Settings** -> **API** and copy:
   - **Project URL** (`https://...supabase.co`)
   - **anon public Key**
5. Open the app -> **Settings** tab -> paste both values -> click **Save & Test Connection**.

> **Team-wide GitHub link options:**
> - **Option A (Recommended):** Paste your public `supabaseUrl` and `supabaseAnonKey` into `DEFAULT_SETTINGS` inside [`js/config.js`](js/config.js) before pushing to GitHub. Every visitor connects automatically.
> - **Option B:** Connect in **Settings** and click **Copy Shareable Link** to share a pre-configured URL with your team.

---

## 2. Run Locally

```bash
cd /Users/kapil/.gemini/antigravity/scratch/designer-db
python3 -m http.server 8080
```

Open [http://localhost:8080](http://localhost:8080).

---

## 3. Deploy to GitHub Pages (Shared Team Link)

```bash
cd /Users/kapil/.gemini/antigravity/scratch/designer-db
git init
git add .
git commit -m "Initial commit: Interior Designers Database with Area-wise Excel reporting"
git branch -M main
git remote add origin https://github.com/<your-username>/designer-db.git
git push -u origin main
```

In GitHub: **Settings** -> **Pages** -> **Deploy from a branch** -> **`main`** / **`/ (root)`** -> **Save**.
