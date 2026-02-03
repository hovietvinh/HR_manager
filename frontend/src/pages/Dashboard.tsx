import { useState, useEffect, useCallback } from "react";
import { supabase } from "../lib/supabase";
import { useCandidatesRealtime } from "../hooks/useCandidatesRealtime";
import { filterSortCandidates } from "../utils/filterSortSearch";
import { getCursorPage, PAGE_SIZE } from "../utils/cursorPagination";
import { createUploadQueue } from "../utils/uploadQueue";
import type { Candidate, Filters, SortField, SortOrder } from "../types/candidate";
import { STATUS_OPTIONS, type AddCandidateInput } from "../types/candidate";
import { RESUMES_BUCKET, MAX_CONCURRENT_UPLOADS } from "../lib/supabase";

const INITIAL_FILTERS: Filters = {
  full_name: "",
  applied_position: "",
  status: "",
  date_from: "",
  date_to: "",
};

export default function Dashboard() {
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState<Filters>(INITIAL_FILTERS);
  const [sortField, setSortField] = useState<SortField>("created_at");
  const [sortOrder, setSortOrder] = useState<SortOrder>("desc");
  const [sortByRelevance, setSortByRelevance] = useState(false);
  const [displayedPage, setDisplayedPage] = useState<Candidate[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [analytics, setAnalytics] = useState<{
    total: number;
    statusRatio: Record<string, number>;
    topPositions: { position: string; count: number }[];
    newLast7: number;
  } | null>(null);
  const [addForm, setAddForm] = useState<AddCandidateInput & { file: File | null }>({
    full_name: "",
    applied_position: "",
    file: null,
  });
  const [addLoading, setAddLoading] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const BATCH_MAX = 5;
  const [batchRows, setBatchRows] = useState<
    { full_name: string; applied_position: string; file: File | null }[]
  >([{ full_name: "", applied_position: "", file: null }]);
  const [batchLoading, setBatchLoading] = useState(false);
  const [batchError, setBatchError] = useState<string | null>(null);

  const fetchCandidates = useCallback(async () => {
    const { data, error } = await supabase
      .from("candidates")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) {
      console.error(error);
      return;
    }
    setCandidates((data as Candidate[]) ?? []);
  }, []);

  useEffect(() => {
    fetchCandidates().finally(() => setLoading(false));
  }, [fetchCandidates]);

  useCandidatesRealtime(
    (c) => setCandidates((prev) => [c, ...prev.filter((x) => x.id !== c.id)]),
    (c) => setCandidates((prev) => prev.map((x) => (x.id === c.id ? c : x))),
    (id) => setCandidates((prev) => prev.filter((x) => x.id !== id)))
  ;

  const filteredSorted = filterSortCandidates(
    candidates,
    filters,
    sortField,
    sortOrder,
    sortByRelevance
  );

  useEffect(() => {
    const filtered = filterSortCandidates(
      candidates,
      filters,
      sortField,
      sortOrder,
      sortByRelevance
    );
    const result = getCursorPage(filtered, PAGE_SIZE, null);
    setDisplayedPage(result.page);
    setNextCursor(result.nextCursor);
  }, [filters, sortField, sortOrder, sortByRelevance, candidates]);

  function loadMore() {
    if (!nextCursor) return;
    const result = getCursorPage(filteredSorted, PAGE_SIZE, nextCursor);
    setDisplayedPage((prev) => [...prev, ...result.page]);
    setNextCursor(result.nextCursor);
  }

  async function fetchAnalytics() {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return;
    const { data, error } = await supabase.functions.invoke("analytics", {
      headers: { Authorization: `Bearer ${session.access_token}` },
    });
    if (error) {
      console.error(error);
      return;
    }
    setAnalytics({
      total: data?.total_candidates ?? 0,
      statusRatio: data?.status_ratio ?? {},
      topPositions: data?.top_3_positions ?? [],
      newLast7: data?.new_in_last_7_days ?? 0,
    });
  }

  const uploadQueue = createUploadQueue<string>(MAX_CONCURRENT_UPLOADS);

  async function uploadResume(file: File): Promise<string> {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) throw new Error("Not authenticated");
    const ext = file.name.split(".").pop() ?? "pdf";
    const path = `${user.id}/${crypto.randomUUID()}.${ext}`;
    const { error } = await supabase.storage.from(RESUMES_BUCKET).upload(path, file, {
      cacheControl: "3600",
      upsert: false,
    });
    if (error) throw error;
    const {
      data: { publicUrl },
    } = supabase.storage.from(RESUMES_BUCKET).getPublicUrl(path);
    return publicUrl;
  }

  async function addCandidate(input: AddCandidateInput & { file: File | null }) {
    setAddError(null);
    setAddLoading(true);
    let resumeUrl: string | undefined;
    if (input.file) {
      try {
        resumeUrl = await uploadQueue.enqueue(() => uploadResume(input.file!));
      } catch (e) {
        setAddError("Failed to upload resume: " + (e as Error).message);
        setAddLoading(false);
        return;
      }
    }
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        setAddError("Not authenticated");
        return;
      }
      const row = {
        user_id: session.user.id,
        full_name: input.full_name.trim(),
        applied_position: input.applied_position.trim(),
        resume_url: resumeUrl ?? null,
        status: "New" as const,
      };
      const { data: newRow, error: insertError } = await supabase
        .from("candidates")
        .insert(row as any)
        .select()
        .single();
      if (insertError) throw insertError;
      setAddForm({ full_name: "", applied_position: "", file: null });
      if (newRow) setCandidates((prev) => [newRow as Candidate, ...prev]);
    } catch (e) {
      setAddError((e as Error).message ?? "Failed to add candidate");
    } finally {
      setAddLoading(false);
    }
  }

  async function addBatch() {
    const rows = batchRows.filter(
      (r) => r.full_name.trim() && r.applied_position.trim()
    );
    if (rows.length === 0) {
      setBatchError("Add at least one row with name and position.");
      return;
    }
    setBatchError(null);
    setBatchLoading(true);
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) {
      setBatchError("Not authenticated");
      setBatchLoading(false);
      return;
    }
    try {
      const urls = await Promise.all(
        rows.map((r) =>
          r.file
            ? uploadQueue.enqueue(() => uploadResume(r.file!))
            : Promise.resolve(null)
        )
      );
      for (let i = 0; i < rows.length; i++) {
        const row = {
          user_id: session.user.id,
          full_name: rows[i].full_name.trim(),
          applied_position: rows[i].applied_position.trim(),
          resume_url: urls[i] ?? null,
          status: "New" as const,
        };
        const { data: newRow, error: insertError } = await supabase
          .from("candidates")
          .insert(row as any)
          .select()
          .single();
        if (insertError) throw insertError;
        if (newRow) setCandidates((prev) => [newRow as Candidate, ...prev]);
      }
      setBatchRows([{ full_name: "", applied_position: "", file: null }]);
    } catch (e) {
      setBatchError((e as Error).message ?? "Batch add failed");
    } finally {
      setBatchLoading(false);
    }
  }

  async function updateStatus(id: string, status: Candidate["status"]) {
    const table = supabase.from("candidates") as ReturnType<typeof supabase.from> & {
      update: (p: { status: string }) => { eq: (col: string, val: string) => Promise<unknown> };
    };
    await table.update({ status }).eq("id", id);
    setCandidates((prev) =>
      prev.map((c) => (c.id === id ? { ...c, status } : c))
    );
  }

  async function deleteCandidate(id: string) {
    if (!confirm("Delete this candidate?")) return;
    await supabase.from("candidates").delete().eq("id", id);
    setCandidates((prev) => prev.filter((c) => c.id !== id));
  }

  if (loading) {
    return (
      <div className="dashboard">
        <p className="loading">Loading candidates...</p>
      </div>
    );
  }

  return (
    <div className="dashboard">
      <header className="dashboard-header">
        <h1>Candidate Dashboard</h1>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => supabase.auth.signOut()}
        >
          Sign out
        </button>
      </header>

      <section className="analytics-section">
        <button type="button" className="btn btn-secondary" onClick={fetchAnalytics}>
          Load analytics
        </button>
        {analytics && (
          <div className="analytics-card">
            <p>Total: {analytics.total}</p>
            <p>New in last 7 days: {analytics.newLast7}</p>
            <p>Status ratio: {JSON.stringify(analytics.statusRatio)}</p>
            <p>Top 3 positions: {JSON.stringify(analytics.topPositions)}</p>
          </div>
        )}
      </section>

      <section className="filters-section">
        <h2>Filters &amp; sort</h2>
        <div className="filters-grid">
          <input
            type="text"
            placeholder="Search name"
            value={filters.full_name}
            onChange={(e) => setFilters((f) => ({ ...f, full_name: e.target.value }))}
          />
          <input
            type="text"
            placeholder="Position"
            value={filters.applied_position}
            onChange={(e) => setFilters((f) => ({ ...f, applied_position: e.target.value }))}
          />
          <select
            value={filters.status}
            onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value }))}
          >
            <option value="">All statuses</option>
            {STATUS_OPTIONS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <input
            type="date"
            placeholder="From date"
            value={filters.date_from}
            onChange={(e) => setFilters((f) => ({ ...f, date_from: e.target.value }))}
          />
          <input
            type="date"
            placeholder="To date"
            value={filters.date_to}
            onChange={(e) => setFilters((f) => ({ ...f, date_to: e.target.value }))}
          />
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={sortByRelevance}
              onChange={(e) => setSortByRelevance(e.target.checked)}
            />
            Sort by relevance
          </label>
          <select
            value={sortField}
            onChange={(e) => setSortField(e.target.value as SortField)}
          >
            <option value="created_at">Date</option>
            <option value="full_name">Name</option>
            <option value="applied_position">Position</option>
            <option value="status">Status</option>
          </select>
          <select
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value as SortOrder)}
          >
            <option value="desc">Desc</option>
            <option value="asc">Asc</option>
          </select>
        </div>
      </section>

      <section className="add-section">
        <h2>Add candidate</h2>
        <form
          className="add-form"
          onSubmit={(e) => {
            e.preventDefault();
            addCandidate(addForm);
          }}
        >
          <input
            type="text"
            placeholder="Full name"
            value={addForm.full_name}
            onChange={(e) => setAddForm((f) => ({ ...f, full_name: e.target.value }))}
            required
          />
          <input
            type="text"
            placeholder="Applied position"
            value={addForm.applied_position}
            onChange={(e) => setAddForm((f) => ({ ...f, applied_position: e.target.value }))}
            required
          />
          <input
            type="file"
            accept=".pdf,.doc,.docx"
            onChange={(e) =>
              setAddForm((f) => ({ ...f, file: e.target.files?.[0] ?? null }))
            }
          />
          {addError && <div className="form-error">{addError}</div>}
          <button type="submit" disabled={addLoading}>
            {addLoading ? "Adding..." : "Add candidate"}
          </button>
        </form>

        <h3 className="batch-title">Batch add (up to {BATCH_MAX}, max {MAX_CONCURRENT_UPLOADS} uploads at a time)</h3>
        <div className="batch-form">
          {batchRows.map((row, idx) => (
            <div key={idx} className="batch-row">
              <input
                type="text"
                placeholder="Full name"
                value={row.full_name}
                onChange={(e) =>
                  setBatchRows((prev) =>
                    prev.map((r, i) =>
                      i === idx ? { ...r, full_name: e.target.value } : r
                    )
                  )
                }
              />
              <input
                type="text"
                placeholder="Position"
                value={row.applied_position}
                onChange={(e) =>
                  setBatchRows((prev) =>
                    prev.map((r, i) =>
                      i === idx ? { ...r, applied_position: e.target.value } : r
                    )
                  )
                }
              />
              <input
                type="file"
                accept=".pdf,.doc,.docx"
                onChange={(e) =>
                  setBatchRows((prev) =>
                    prev.map((r, i) =>
                      i === idx ? { ...r, file: e.target.files?.[0] ?? null } : r
                    )
                  )
                }
              />
              {batchRows.length > 1 && (
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={() =>
                    setBatchRows((prev) => prev.filter((_, i) => i !== idx))
                  }
                >
                  Remove
                </button>
              )}
            </div>
          ))}
          {batchRows.length < BATCH_MAX && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() =>
                setBatchRows((prev) => [
                  ...prev,
                  { full_name: "", applied_position: "", file: null },
                ])
              }
            >
              Add row
            </button>
          )}
          {batchError && <div className="form-error">{batchError}</div>}
          <button
            type="button"
            className="btn btn-secondary"
            onClick={addBatch}
            disabled={batchLoading}
          >
            {batchLoading ? "Adding batch..." : "Add batch"}
          </button>
        </div>
      </section>

      <section className="list-section">
        <h2>Candidates ({filteredSorted.length})</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Position</th>
                <th>Status</th>
                <th>CV</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {displayedPage.map((c) => (
                <tr key={c.id}>
                  <td>{c.full_name}</td>
                  <td>{c.applied_position}</td>
                  <td>
                    <select
                      value={c.status}
                      onChange={(e) =>
                        updateStatus(c.id, e.target.value as Candidate["status"])
                      }
                    >
                      {STATUS_OPTIONS.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    {c.resume_url ? (
                      <a href={c.resume_url} target="_blank" rel="noopener noreferrer">
                        View CV
                      </a>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={() => deleteCandidate(c.id)}
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {nextCursor && (
          <button type="button" className="btn btn-secondary load-more" onClick={loadMore}>
            Load more
          </button>
        )}
      </section>
    </div>
  );
}
