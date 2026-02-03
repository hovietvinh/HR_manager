# HR Candidate Manager

A small web app for HR staff to sign up, sign in, and manage candidate profiles. Frontend is React + TypeScript (Vite); backend and data use Supabase (Auth, Database, Edge Functions, Storage, Realtime).

**Tech:** React 19, TypeScript, Vite, React Router, Supabase (Auth, PostgreSQL, Edge Functions, Storage, Realtime).

**Features:** Sign up / sign in with Supabase Auth. View candidate list (name, position, status, CV link). Add new candidates and upload CVs to Storage. Update status (New → Interviewing → Hired) and delete. Filter, search, and sort by name, position, status, and date range. Cursor-based pagination so loading more stays stable with no duplicates or gaps. Concurrent CV upload with a queue that limits how many files run at once. Optional Edge Function analytics (total candidates, status ratio, top positions, new in last 7 days). Data is scoped per user via RLS.

---

## Run with Docker

Copy `.env.docker.example` to `.env`, set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (from your Supabase project, Settings → API). Then:

```bash
docker compose up --build -d
```

Open http://localhost:3000. To stop: `docker compose down`. To remove DB volume: `docker compose down -v`.

---

