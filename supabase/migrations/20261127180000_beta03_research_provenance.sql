-- Preserve reviewable research on the existing owner-scoped rows.
-- A NULL value identifies historical results whose structured provenance is unknown.
alter table public.discovered_problems
  add column research_provenance jsonb
  check (jsonb_typeof(research_provenance) = 'object');

alter table public.evidence_analysis
  add column research_provenance jsonb
  check (jsonb_typeof(research_provenance) = 'object');

comment on column public.discovered_problems.research_provenance is
  'Owner-private Discovery citations and hypotheses. NULL means structured provenance is unavailable.';
comment on column public.evidence_analysis.research_provenance is
  'Owner-private Scan evidence excerpts, claim references and workflow metadata. NULL means structured provenance is unavailable.';
