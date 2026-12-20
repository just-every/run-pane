-- pane_visits remains the complete traffic ledger, including old Worker writes.
-- Only signed visits have a known render. Keep that subset at report granularity.
CREATE TABLE pane_rendered_visits (
  revision_id TEXT NOT NULL,
  page_id TEXT NOT NULL,
  path TEXT NOT NULL,
  source TEXT NOT NULL,
  campaign TEXT NOT NULL,
  medium TEXT NOT NULL,
  campaign_source TEXT NOT NULL,
  count INTEGER NOT NULL,
  PRIMARY KEY(revision_id,page_id,path,source,campaign,medium,campaign_source)
);

-- A receipt adds one anonymous count, regardless of how many goals it meets.
-- Keep the page that led to the form separate from the form actually rendered.
CREATE TABLE pane_inquiry_outcomes (
  revision_id TEXT NOT NULL,
  page_id TEXT NOT NULL,
  path TEXT NOT NULL,
  source TEXT NOT NULL,
  campaign TEXT NOT NULL,
  medium TEXT NOT NULL,
  campaign_source TEXT NOT NULL,
  form_revision_id TEXT NOT NULL,
  form_page_id TEXT NOT NULL,
  form_path TEXT NOT NULL,
  form_id TEXT NOT NULL,
  count INTEGER NOT NULL,
  PRIMARY KEY(revision_id,page_id,path,source,campaign,medium,campaign_source,form_revision_id,form_page_id,form_path,form_id)
);
