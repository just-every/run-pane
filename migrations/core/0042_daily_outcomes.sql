-- 0041 remains writable by older Workers. Its counts have no recoverable day.
-- Include unsigned visits (empty revision and page) to distinguish an observed
-- day from traffic recorded only in the older pane_visits ledger.
CREATE TABLE pane_daily_visits (
  day TEXT NOT NULL,
  revision_id TEXT NOT NULL,
  page_id TEXT NOT NULL,
  path TEXT NOT NULL,
  source TEXT NOT NULL,
  campaign TEXT NOT NULL,
  medium TEXT NOT NULL,
  campaign_source TEXT NOT NULL,
  count INTEGER NOT NULL,
  PRIMARY KEY(day,revision_id,page_id,path,source,campaign,medium,campaign_source)
);

CREATE TABLE pane_daily_inquiries (
  day TEXT NOT NULL,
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
  PRIMARY KEY(day,revision_id,page_id,path,source,campaign,medium,campaign_source,form_revision_id,form_page_id,form_path,form_id)
);
