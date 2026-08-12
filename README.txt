PLANT PRE-CHECK LIVE
====================
This build is connected to the existing Supabase project.

Host the contents of this folder on any HTTPS static host (GitHub Pages, Netlify, Cloudflare Pages, etc.).
Open index.html through the hosted URL. Do not run by double-clicking the file if you want PWA/service-worker features.

Features:
- Existing Plant Inspection Checklist UI
- Online inspection records
- PDFs uploaded to Supabase Storage
- Live dashboard with realtime refresh
- Search/date history
- Local IndexedDB copy retained as a fallback

UPGRADE v2
----------
- Download all matching inspection PDFs as a single ZIP.
- Dashboard one-click ZIP for the selected date.
- History ZIP respects current date/search filters.
- Cleaner dashboard/history presentation.
- Restored visible Backup/Restore controls already expected by app.js.
- Core inspection, signature, PDF generation, Supabase save and realtime logic retained.

UPGRADE v3
----------
- Settings now save operators, machines and checklist items to Supabase.
- Settings dialog close/add/delete behavior repaired.
- Saved inspections can be permanently deleted, including their Supabase PDF.
- Live Dashboard redesigned to a cleaner table/card layout based on the approved visual direction.
- Core inspection form, signatures, PDF generation, live saving and bulk ZIP remain unchanged.
