-- Keep every old visit in its original bucket. No revision can be recovered
-- from a path, a publication date or the revision that happens to be live.
CREATE TABLE pane_rendered_visits (
  day TEXT NOT NULL,
  path TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'Unknown',
  device TEXT NOT NULL DEFAULT 'unknown',
  country TEXT NOT NULL DEFAULT '',
  region TEXT NOT NULL DEFAULT '',
  campaign TEXT NOT NULL DEFAULT '',
  referrer TEXT NOT NULL DEFAULT '',
  medium TEXT NOT NULL DEFAULT '',
  campaign_source TEXT NOT NULL DEFAULT '',
  count INTEGER NOT NULL DEFAULT 0,
  revision_id TEXT NOT NULL DEFAULT '',
  page_id TEXT NOT NULL DEFAULT '',
  PRIMARY KEY(day,path,source,device,country,region,campaign,referrer,medium,campaign_source,revision_id,page_id)
);
INSERT INTO pane_rendered_visits(day,path,source,device,country,region,campaign,referrer,medium,campaign_source,count)
SELECT day,path,source,device,country,region,campaign,referrer,medium,campaign_source,count FROM pane_visits;
DROP TABLE pane_visits;
ALTER TABLE pane_rendered_visits RENAME TO pane_visits;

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
